import { BadRequestException, Injectable } from "@nestjs/common";
import { execFile as execFileCallback } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { PrismaService } from "../prisma/prisma.service.js";
import { CreateProjectDto } from "./create-project.dto.js";

const execFile = promisify(execFileCallback);

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.project.findMany({
      where: { workspace: { slug: "ahmad-workspace" }, status: "ACTIVE" },
      orderBy: { updatedAt: "desc" },
      include: { _count: { select: { tasks: true } } },
    });
  }

  async create(input: CreateProjectDto) {
    const repositoryUrl = input.repositoryUrl?.trim() || null;
    if (repositoryUrl) {
      let parsed: URL;
      try { parsed = new URL(repositoryUrl); } catch { throw new BadRequestException("URL repo tidak valid."); }
      if (!["https:", "ssh:"].includes(parsed.protocol) || parsed.username || parsed.password) {
        throw new BadRequestException("Repo harus menggunakan URL HTTPS atau SSH tanpa kredensial di URL.");
      }
    }
    const workspace = await this.prisma.workspace.upsert({
      where: { slug: "ahmad-workspace" },
      update: {},
      create: { slug: "ahmad-workspace", name: "Ahmad's Workspace" },
    });
    return this.prisma.project.upsert({
      where: { workspaceId_name: { workspaceId: workspace.id, name: input.name.trim() } },
      update: {
        description: input.description?.trim() ?? "",
        ...(input.repositoryUrl !== undefined ? { repositoryUrl } : {}),
        ...(input.repositoryPath !== undefined ? { repositoryPath: input.repositoryPath.trim() || null } : {}),
      },
      create: {
        workspaceId: workspace.id,
        name: input.name.trim(),
        description: input.description?.trim() ?? "",
        repositoryUrl,
        repositoryPath: input.repositoryPath?.trim() || null,
      },
      include: { _count: { select: { tasks: true } } },
    });
  }

  async repositoryStatus(projectId: string) {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, workspace: { slug: "ahmad-workspace" } },
      select: { repositoryUrl: true, repositoryPath: true },
    });
    if (!project) throw new BadRequestException("Project tidak ditemukan di workspace ini.");
    if (!project.repositoryUrl && !project.repositoryPath) {
      return { configured: false, readyForWorktree: false, blockers: ["Tautkan URL Git dan folder repo lokal terlebih dahulu."], warnings: [] };
    }
    if (!project.repositoryPath) {
      return { configured: true, available: false, readyForWorktree: false, blockers: ["Folder repo lokal belum diisi."], warnings: [] };
    }
    const allowedRootSetting = process.env.REPOSITORY_ROOT?.trim();
    if (!allowedRootSetting) {
      return { configured: true, available: false, readyForWorktree: false, blockers: ["REPOSITORY_ROOT belum dikonfigurasi; pemeriksaan filesystem dinonaktifkan."], warnings: [] };
    }

    let root: string;
    try {
      const requestedPath = resolve(project.repositoryPath);
      if (!existsSync(requestedPath) || !statSync(requestedPath).isDirectory()) {
        return { configured: true, available: false, readyForWorktree: false, blockers: ["Folder repo lokal tidak ditemukan atau bukan folder."], warnings: [] };
      }
      root = realpathSync(requestedPath);
      const allowedRoot = realpathSync(resolve(allowedRootSetting));
      const pathFromAllowedRoot = relative(allowedRoot, root);
      if (pathFromAllowedRoot === ".." || pathFromAllowedRoot.startsWith(`..${sep}`) || isAbsolute(pathFromAllowedRoot)) {
        return { configured: true, available: false, readyForWorktree: false, blockers: ["Folder repo berada di luar REPOSITORY_ROOT yang diizinkan."], warnings: [] };
      }
    } catch {
      return { configured: true, available: false, readyForWorktree: false, blockers: ["Folder repo atau REPOSITORY_ROOT tidak dapat dibaca oleh server API."], warnings: [] };
    }

    const dotGit = join(root, ".git");
    if (!existsSync(dotGit)) {
      return { configured: true, available: false, repositoryPath: root, readyForWorktree: false, blockers: ["Folder lokal ini bukan working tree Git (.git tidak ditemukan)."], warnings: [] };
    }
    let gitDirectory = dotGit;
    if (statSync(dotGit).isFile()) {
      const match = readFileSync(dotGit, "utf8").trim().match(/^gitdir:\s*(.+)$/i);
      if (!match) return { configured: true, available: false, repositoryPath: root, readyForWorktree: false, blockers: ["File .git tidak valid."], warnings: [] };
      gitDirectory = resolve(root, match[1]);
    }

    const git = async (args: string[]) => (await execFile("git", [`--git-dir=${gitDirectory}`, `--work-tree=${root}`, ...args], {
      windowsHide: true,
      timeout: 5000,
      maxBuffer: 1024 * 1024,
      encoding: "utf8",
    })).stdout.trim();

    try {
      const [branch, status, remoteUrl] = await Promise.all([
        git(["symbolic-ref", "--short", "HEAD"]).catch(() => "DETACHED"),
        git(["status", "--porcelain", "--untracked-files=all"]),
        git(["remote", "get-url", "origin"]).catch(() => ""),
      ]);
      const hasCommit = await git(["rev-parse", "--verify", "HEAD"]).then(() => true).catch(() => false);
      const lines = status ? status.split(/\r?\n/).filter(Boolean) : [];
      const untrackedFileCount = lines.filter((line) => line.startsWith("??")).length;
      const changedFileCount = lines.length - untrackedFileCount;
      const blockers: string[] = [];
      const warnings: string[] = [];
      if (!hasCommit) blockers.push("Repo belum memiliki commit dasar; Git worktree belum dapat dibuat.");
      if (lines.length > 0) blockers.push(`Working tree memiliki ${lines.length} perubahan (${untrackedFileCount} file belum dilacak); simpan atau commit sebelum membuat worktree.`);
      const normalizeRemote = (value: string) => value.trim().toLowerCase().replace(/\.git$/, "").replace(/\/$/, "");
      const remoteMatches = Boolean(project.repositoryUrl && remoteUrl && normalizeRemote(project.repositoryUrl) === normalizeRemote(remoteUrl));
      if (project.repositoryUrl && !remoteUrl) warnings.push("Remote origin belum dikonfigurasi pada repo lokal.");
      else if (project.repositoryUrl && remoteUrl && !remoteMatches) warnings.push("URL origin lokal berbeda dari URL repo yang ditautkan ke project.");
      return {
        configured: true,
        available: true,
        repositoryPath: root,
        branch,
        hasCommit,
        workingTreeClean: lines.length === 0,
        changedFileCount,
        untrackedFileCount,
        remoteUrl: remoteUrl || null,
        remoteMatches,
        readyForWorktree: blockers.length === 0,
        blockers,
        warnings,
      };
    } catch {
      return { configured: true, available: false, repositoryPath: root, readyForWorktree: false, blockers: ["Git gagal membaca status repo. Pastikan Git tersedia di PATH server API."], warnings: [] };
    }
  }
}
