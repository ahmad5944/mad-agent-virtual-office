import { InjectQueue } from "@nestjs/bullmq";
import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { execFile as execFileCallback } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { Queue } from "bullmq";
import { ProjectsService } from "../projects/projects.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { CreateTaskDto } from "./create-task.dto.js";

const execFile = promisify(execFileCallback);

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
    @InjectQueue("agent-runs") private readonly agentQueue: Queue,
    @InjectQueue("agent-implementations") private readonly implementationQueue: Queue,
  ) {}

  list() {
    return this.prisma.task.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        project: { select: { id: true, name: true, repositoryUrl: true, repositoryPath: true } },
        assignedAgent: { select: { id: true, name: true, role: true } },
        events: { orderBy: { createdAt: "desc" }, take: 20 },
        approvals: { orderBy: { createdAt: "desc" }, take: 3 },
      },
    });
  }

  async create(input: CreateTaskDto) {
    const workspace = await this.prisma.workspace.upsert({
      where: { slug: "ahmad-workspace" },
      update: {},
      create: { slug: "ahmad-workspace", name: "Ahmad's Workspace" },
    });
    const project = input.projectId
      ? await this.prisma.project.findFirst({ where: { id: input.projectId, workspaceId: workspace.id, status: "ACTIVE" } })
      : await this.prisma.project.upsert({
          where: { workspaceId_name: { workspaceId: workspace.id, name: input.projectName?.trim() || "Client Portal" } },
          update: {},
          create: { workspaceId: workspace.id, name: input.projectName?.trim() || "Client Portal" },
        });
    if (!project) throw new NotFoundException("Project aktif tidak ditemukan di workspace ini.");
    const brief = input.brief.trim();
    const task = await this.prisma.task.create({
      data: {
        projectId: project.id,
        title: brief.length > 78 ? `${brief.slice(0, 75)}...` : brief,
        brief,
        status: "QUEUED",
        events: { create: { type: "TASK_RECEIVED", message: "Brief diterima dan disimpan." } },
      },
      include: { project: { select: { id: true, name: true, repositoryUrl: true, repositoryPath: true } } },
    });

    try {
      await this.agentQueue.add("plan-task", { taskId: task.id }, {
        jobId: task.id,
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: { age: 86400, count: 500 },
        removeOnFail: { age: 604800 },
      });
    } catch {
      await this.prisma.task.update({ where: { id: task.id }, data: { status: "BLOCKED" } });
      await this.prisma.taskEvent.create({ data: { taskId: task.id, type: "QUEUE_UNAVAILABLE", message: "Tugas tersimpan, tetapi Redis belum tersedia sehingga belum masuk antrean." } });
      throw new ServiceUnavailableException({ message: "Brief tersimpan, tetapi antrean Redis belum tersedia.", taskId: task.id });
    }

    return task;
  }

  async retry(taskId: string) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException("Tugas tidak ditemukan.");
    if (task.status !== "BLOCKED") throw new BadRequestException("Hanya tugas yang terblokir yang dapat dikirim ulang.");

    await this.prisma.task.update({ where: { id: task.id }, data: { status: "QUEUED" } });
    await this.prisma.taskEvent.create({ data: { taskId: task.id, type: "TASK_REQUEUED", message: "Tugas dikirim ulang ke antrean agen." } });
    try {
      await this.agentQueue.add("plan-task", { taskId: task.id }, {
        jobId: `${task.id}-retry-${Date.now()}`,
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: { age: 86400, count: 500 },
        removeOnFail: { age: 604800 },
      });
    } catch {
      await this.prisma.task.update({ where: { id: task.id }, data: { status: "BLOCKED" } });
      throw new ServiceUnavailableException("Redis belum tersedia. Tugas belum dapat dikirim ulang.");
    }
    return { id: task.id, status: "QUEUED" as const };
  }

  async execute(taskId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, project: { workspace: { slug: "ahmad-workspace" } } },
    });
    if (!task) throw new NotFoundException("Tugas tidak ditemukan di workspace ini.");
    if (task.status !== "APPROVED") throw new ConflictException("Rencana harus disetujui sebelum implementasi dimulai.");
    if (!task.worktreePath || !task.worktreeBranch || !existsSync(task.worktreePath)) {
      throw new ConflictException("Siapkan worktree tugas terlebih dahulu.");
    }
    if ((process.env.AI_MODE ?? "demo").toLowerCase() !== "openai" || !process.env.OPENAI_API_KEY?.trim()) {
      throw new ServiceUnavailableException("Coding agent memerlukan AI_MODE=openai dan OPENAI_API_KEY pada backend/.env.");
    }
    if ((process.env.AGENT_SANDBOX ?? "docker").toLowerCase() !== "docker") {
      throw new ServiceUnavailableException("Eksekusi coding hanya tersedia melalui sandbox Docker.");
    }
    const sandboxImage = process.env.AGENT_SANDBOX_IMAGE ?? "node:22-bookworm-slim";
    try {
      await execFile("docker", ["image", "inspect", sandboxImage], {
        windowsHide: true,
        timeout: 5000,
        maxBuffer: 64 * 1024,
        encoding: "utf8",
      });
    } catch {
      throw new ServiceUnavailableException(`Docker atau image sandbox '${sandboxImage}' belum siap. Jalankan Docker, lalu docker pull ${sandboxImage}.`);
    }

    await this.prisma.$transaction(async (transaction) => {
      const claimed = await transaction.task.updateMany({
        where: { id: task.id, status: "APPROVED" },
        data: { status: "IN_PROGRESS", assignedAgentId: "kiki" },
      });
      if (claimed.count !== 1) throw new ConflictException("Tugas sudah mulai diproses atau statusnya berubah.");
      await transaction.agent.updateMany({ where: { id: "kiki" }, data: { status: "WORKING" } });
      await transaction.taskEvent.create({ data: { taskId: task.id, type: "IMPLEMENTATION_QUEUED", message: `Kiki masuk antrean untuk branch ${task.worktreeBranch}. Perubahan tetap di worktree dan tidak akan di-commit atau di-push otomatis.` } });
    });
    try {
      await this.implementationQueue.add("execute-task", { taskId: task.id }, {
        jobId: `${task.id}-implementation-${Date.now()}`,
        attempts: 1,
        removeOnComplete: { age: 86400, count: 500 },
        removeOnFail: { age: 604800 },
      });
    } catch {
      await this.prisma.$transaction([
        this.prisma.task.update({ where: { id: task.id }, data: { status: "APPROVED", assignedAgentId: null } }),
        this.prisma.agent.updateMany({ where: { id: "kiki" }, data: { status: "AVAILABLE" } }),
        this.prisma.taskEvent.create({ data: { taskId: task.id, type: "IMPLEMENTATION_QUEUE_FAILED", message: "Redis belum tersedia. Implementasi belum dimulai; tugas dikembalikan ke status disetujui." } }),
      ]);
      throw new ServiceUnavailableException("Redis belum tersedia. Implementasi belum dapat dimulai.");
    }
    return { taskId: task.id, status: "IN_PROGRESS" as const };
  }

  async reviewImplementation(taskId: string, decision: "ACCEPT" | "REQUEST_CHANGES", note?: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, project: { workspace: { slug: "ahmad-workspace" } } },
    });
    if (!task) throw new NotFoundException("Tugas tidak ditemukan di workspace ini.");
    if (task.status !== "REVIEW") throw new ConflictException("Tugas belum memiliki hasil implementasi untuk direview.");
    if (decision === "REQUEST_CHANGES" && !note?.trim()) {
      throw new BadRequestException("Tuliskan catatan perubahan yang perlu dilakukan.");
    }

    const accepted = decision === "ACCEPT";
    await this.prisma.$transaction(async (transaction) => {
      const reviewed = await transaction.task.updateMany({
        where: { id: task.id, status: "REVIEW" },
        data: { status: accepted ? "COMPLETED" : "APPROVED", assignedAgentId: null },
      });
      if (reviewed.count !== 1) throw new ConflictException("Status tugas berubah saat review. Segarkan daftar lalu coba kembali.");
      await transaction.agent.updateMany({ where: { id: "kiki" }, data: { status: "AVAILABLE" } });
      await transaction.taskEvent.create({
        data: {
          taskId: task.id,
          type: accepted ? "IMPLEMENTATION_ACCEPTED" : "IMPLEMENTATION_REVISION_REQUESTED",
          message: accepted ? "Ahmad menerima hasil implementasi Kiki." : note!.trim(),
        },
      });
    });

    return { taskId: task.id, status: accepted ? "COMPLETED" as const : "APPROVED" as const };
  }

  async prepareWorktree(taskId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, project: { workspace: { slug: "ahmad-workspace" } } },
      include: { project: true },
    });
    if (!task) throw new NotFoundException("Tugas tidak ditemukan di workspace ini.");
    if (task.status !== "APPROVED") throw new ConflictException("Setujui rencana tugas sebelum menyiapkan worktree.");
    if (task.worktreePath && task.worktreeBranch && existsSync(task.worktreePath)) {
      return { taskId, status: "READY", path: task.worktreePath, branch: task.worktreeBranch, createdAt: task.worktreeCreatedAt };
    }

    const preflight = await this.projects.repositoryStatus(task.projectId);
    if (!preflight.readyForWorktree || !preflight.repositoryPath) {
      throw new ConflictException({ message: "Repo belum siap untuk worktree.", blockers: preflight.blockers, warnings: preflight.warnings });
    }
    if (task.project.repositoryUrl && !preflight.remoteMatches) {
      throw new ConflictException("Remote origin lokal berbeda dari URL repo project. Samakan URL sebelum menyiapkan worktree.");
    }

    const repositoryRoot = realpathSync(preflight.repositoryPath);
    const gitMetadata = join(repositoryRoot, ".git");
    if (!existsSync(gitMetadata)) throw new ConflictException("Folder .git tidak ditemukan di repo project.");
    let gitDirectory = gitMetadata;
    if (statSync(gitMetadata).isFile()) {
      const gitPointer = readFileSync(gitMetadata, "utf8").trim().match(/^gitdir:\s*(.+)$/i);
      if (!gitPointer) throw new ConflictException("File .git tidak valid.");
      gitDirectory = resolve(repositoryRoot, gitPointer[1]);
    }

    const worktreeParent = join(repositoryRoot, ".mad-agent", "worktrees");
    mkdirSync(worktreeParent, { recursive: true });
    const canonicalParent = realpathSync(worktreeParent);
    const relativeParent = relative(repositoryRoot, canonicalParent);
    if (relativeParent === ".." || relativeParent.startsWith(`..${sep}`) || isAbsolute(relativeParent)) {
      throw new ConflictException("Folder worktree berada di luar repo yang diizinkan.");
    }
    const worktreePath = join(canonicalParent, task.id);
    const worktreeBranch = `mad/task/${task.id}`;
    if (existsSync(worktreePath)) throw new ConflictException("Folder worktree sudah ada tetapi belum terdaftar pada tugas ini.");

    const git = async (args: string[]) => (await execFile("git", [`--git-dir=${gitDirectory}`, `--work-tree=${repositoryRoot}`, ...args], {
      windowsHide: true,
      timeout: 15000,
      maxBuffer: 1024 * 1024,
      encoding: "utf8",
    })).stdout.trim();

    await git(["worktree", "add", "-b", worktreeBranch, worktreePath, "HEAD"]);
    const createdAt = new Date();
    try {
      await this.prisma.$transaction([
        this.prisma.task.update({
          where: { id: task.id },
          data: { worktreePath, worktreeBranch, worktreeCreatedAt: createdAt },
        }),
        this.prisma.taskEvent.create({
          data: { taskId: task.id, type: "WORKTREE_READY", message: `Worktree terisolasi disiapkan pada branch ${worktreeBranch}. Agen belum menjalankan perubahan kode.` },
        }),
      ]);
    } catch (error) {
      await git(["worktree", "remove", "--force", worktreePath]).catch(() => undefined);
      await git(["branch", "-D", worktreeBranch]).catch(() => undefined);
      throw error;
    }
    return { taskId, status: "READY", path: worktreePath, branch: worktreeBranch, createdAt };
  }

  async decide(taskId: string, approvalId: string, decision: "APPROVE" | "REJECT") {
    const approval = await this.prisma.approval.findFirst({ where: { id: approvalId, taskId } });
    if (!approval) throw new NotFoundException("Persetujuan tidak ditemukan untuk tugas ini.");
    if (approval.status !== "PENDING") throw new BadRequestException("Persetujuan ini sudah diputuskan.");

    const approved = decision === "APPROVE";
    const nextStatus = approved ? "APPROVED" : "BLOCKED";
    await this.prisma.$transaction([
      this.prisma.approval.update({
        where: { id: approval.id },
        data: { status: approved ? "APPROVED" : "REJECTED", decidedAt: new Date() },
      }),
      this.prisma.task.update({ where: { id: taskId }, data: { status: nextStatus } }),
      this.prisma.taskEvent.create({
        data: {
          taskId,
          type: approved ? "PLAN_APPROVED" : "PLAN_REJECTED",
          message: approved
            ? "Rencana kerja Momo disetujui. Tahap eksekusi kode belum diaktifkan."
            : "Rencana kerja belum disetujui. Perlu diperbaiki sebelum pekerjaan dilanjutkan.",
        },
      }),
    ]);
    return { taskId, status: nextStatus };
  }
}
