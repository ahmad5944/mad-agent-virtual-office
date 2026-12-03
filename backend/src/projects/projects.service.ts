import { BadRequestException, Injectable, NotImplementedException } from "@nestjs/common";
import { execFile as execFileCallback } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import { assertWorktreeOutsideRepository, getConfiguredWorktreeRoot, resolvePathThroughExistingParents } from "../config/worktree-path.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { CreateProjectDto } from "./create-project.dto.js";

const execFile = promisify(execFileCallback);

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  async chooseRepositoryFolder() {
    if (process.platform !== "win32") {
      throw new NotImplementedException("Pemilih folder sistem saat ini tersedia pada Windows.");
    }
    const script = [
      "Add-Type -AssemblyName System.Windows.Forms",
      "$dialog = New-Object System.Windows.Forms.FolderBrowserDialog",
      "$dialog.Description = 'Pilih folder root repository aplikasi'",
      "$dialog.ShowNewFolderButton = $false",
      "if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Write($dialog.SelectedPath) }",
    ].join("; ");
    try {
      const { stdout } = await execFile("powershell.exe", ["-NoLogo", "-NoProfile", "-STA", "-Command", script], {
        windowsHide: false,
        timeout: 120_000,
        maxBuffer: 1024 * 1024,
        encoding: "utf8",
      });
      return { path: stdout.trim() || null };
    } catch (error) {
      throw new BadRequestException(error instanceof Error && error.message.includes("timed out")
        ? "Pemilihan folder dibatalkan karena batas waktu habis."
        : "Dialog pemilih folder Windows tidak dapat dibuka.");
    }
  }

  list() {
    return this.prisma.project.findMany({
      where: { workspace: { slug: "ahmad-workspace" } },
      orderBy: { updatedAt: "desc" },
      include: { _count: { select: { tasks: true } } },
    });
  }

  async create(input: CreateProjectDto) {
    const repositoryUrl = input.repositoryUrl?.trim() || null;
    const repositoryPath = input.repositoryPath.trim();
    if (!isAbsolute(repositoryPath)) throw new BadRequestException("Path folder aplikasi harus berupa absolute path, misalnya D:\\Projects\\Aplikasi.");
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
        repositoryPath,
      },
      create: {
        workspaceId: workspace.id,
        name: input.name.trim(),
        description: input.description?.trim() ?? "",
        repositoryUrl,
        repositoryPath,
      },
      include: { _count: { select: { tasks: true } } },
    });
  }

  async updateStatus(projectId: string, status: "ACTIVE" | "PAUSED") {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, workspace: { slug: "ahmad-workspace" } },
    });
    if (!project) throw new BadRequestException("Project tidak ditemukan di workspace ini.");
    return this.prisma.project.update({
      where: { id: project.id },
      data: { status },
      include: { _count: { select: { tasks: true } } },
    });
  }

  async repositoryStatus(projectId: string) {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, workspace: { slug: "ahmad-workspace" } },
      select: { repositoryUrl: true, repositoryPath: true },
    });
    if (!project) throw new BadRequestException("Project tidak ditemukan di workspace ini.");
    if (!project.repositoryPath) {
      return { configured: false, available: false, readyForWorktree: false, blockers: ["Masukkan path folder aplikasi pada project."], warnings: [] };
    }

    let root: string;
    try {
      if (!isAbsolute(project.repositoryPath)) {
        return { configured: true, available: false, readyForWorktree: false, blockers: ["Path folder aplikasi harus berupa absolute path."], warnings: [] };
      }
      const requestedPath = resolve(project.repositoryPath);
      if (!existsSync(requestedPath) || !statSync(requestedPath).isDirectory()) {
        return { configured: true, available: false, readyForWorktree: false, blockers: ["Folder aplikasi tidak ditemukan pada mesin API atau bukan folder."], warnings: [] };
      }
      root = realpathSync(requestedPath);
    } catch {
      return { configured: true, available: false, readyForWorktree: false, blockers: ["Path folder aplikasi tidak dapat dibaca oleh server API."], warnings: [] };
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
      try {
        assertWorktreeOutsideRepository(root, resolvePathThroughExistingParents(getConfiguredWorktreeRoot()));
      } catch (error) {
        blockers.push(error instanceof Error ? error.message : "Folder worktree belum dapat digunakan.");
      }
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
