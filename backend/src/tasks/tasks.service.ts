import { InjectQueue } from "@nestjs/bullmq";
import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Queue } from "bullmq";
import { PrismaService } from "../prisma/prisma.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import { CreateTaskDto } from "./create-task.dto.js";
import { TaskCancellationRegistry } from "./task-cancellation.registry.js";

const taskStatuses = ["DRAFT", "QUEUED", "PLANNING", "IN_PROGRESS", "WAITING_APPROVAL", "APPROVED", "REVIEW", "COMPLETED", "BLOCKED", "CANCELLED"] as const;

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue("agent-runs") private readonly agentQueue: Queue,
    @InjectQueue("agent-executions") private readonly executionQueue: Queue,
    private readonly cancellations: TaskCancellationRegistry,
  ) {}

  list() {
    return this.prisma.task.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        project: { select: { id: true, name: true } },
        assignedAgent: { select: { id: true, name: true, role: true } },
        events: { where: { type: { not: "AI_USAGE_RECORDED" } }, orderBy: { createdAt: "desc" }, take: 20 },
        approvals: { orderBy: { createdAt: "desc" }, take: 3 },
      },
    });
  }

  async actionable(projectId?: string) {
    const projects = await this.prisma.project.findMany({
      where: { workspace: { slug: "ahmad-workspace" }, ...(projectId ? { id: projectId } : {}) },
      select: { id: true },
    });
    const where: Prisma.TaskWhereInput = {
      projectId: { in: projects.map((project) => project.id) },
      status: { in: ["WAITING_APPROVAL", "REVIEW", "BLOCKED"] },
    };
    const [total, data] = await Promise.all([
      this.prisma.task.count({ where }),
      this.prisma.task.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: 50,
        include: {
          project: { select: { id: true, name: true } },
          events: { where: { type: { not: "AI_USAGE_RECORDED" } }, orderBy: { createdAt: "desc" }, take: 20 },
          approvals: { orderBy: { createdAt: "desc" }, take: 3 },
        },
      }),
    ]);
    return { data, total };
  }

  async search(input: { projectId?: string; query?: string; status?: string; taskId?: string; page?: string; pageSize?: string }) {
    const page = Math.max(1, Math.min(100_000, Number.parseInt(input.page ?? "1", 10) || 1));
    const pageSize = Math.max(1, Math.min(50, Number.parseInt(input.pageSize ?? "20", 10) || 20));
    const projects = await this.prisma.project.findMany({
      where: { workspace: { slug: "ahmad-workspace" }, ...(input.projectId ? { id: input.projectId } : {}) },
      select: { id: true },
    });
    const projectIds = projects.map((project) => project.id);
    const query = input.query?.trim().slice(0, 200);
    const status = input.status ?? "ALL";
    const exactStatus = taskStatuses.find((candidate) => candidate === status);
    const statusFilter: Prisma.TaskWhereInput["status"] = status === "ACTIVE"
      ? { in: ["QUEUED", "PLANNING", "IN_PROGRESS"] }
      : status === "WAITING" ? { in: ["WAITING_APPROVAL", "REVIEW"] }
        : status === "ACTIONABLE" ? { in: ["WAITING_APPROVAL", "REVIEW", "BLOCKED"] }
        : exactStatus ? exactStatus : undefined;
    const where: Prisma.TaskWhereInput = {
      projectId: { in: projectIds },
      ...(input.taskId ? { id: input.taskId } : {}),
      ...(query ? { OR: [{ title: { contains: query, mode: "insensitive" } }, { brief: { contains: query, mode: "insensitive" } }] } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
    };
    const [total, data] = await Promise.all([
      this.prisma.task.count({ where }),
      this.prisma.task.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          project: { select: { id: true, name: true } },
          assignedAgent: { select: { id: true, name: true, role: true } },
          events: { where: { type: { not: "AI_USAGE_RECORDED" } }, orderBy: { createdAt: "desc" }, take: 20 },
          approvals: { orderBy: { createdAt: "desc" }, take: 3 },
        },
      }),
    ]);
    return { data, total, page, pageSize, pageCount: Math.ceil(total / pageSize) };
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
    if (project.status !== "ACTIVE") throw new BadRequestException("Project sedang dijeda. Aktifkan kembali sebelum mengirim brief baru.");
    const brief = input.brief.trim();
    const task = await this.prisma.task.create({
      data: {
        projectId: project.id,
        title: input.title?.trim() || (brief.length > 78 ? `${brief.slice(0, 75)}...` : brief),
        brief,
        status: "QUEUED",
        events: { create: { type: "TASK_RECEIVED", message: "Brief diterima dan disimpan." } },
      },
      include: { project: { select: { id: true, name: true } } },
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
      const blocked = await this.prisma.task.updateMany({ where: { id: task.id, status: "QUEUED", updatedAt: task.updatedAt }, data: { status: "BLOCKED" } });
      if (blocked.count) await this.prisma.taskEvent.create({ data: { taskId: task.id, type: "QUEUE_UNAVAILABLE", message: "Tugas tersimpan, tetapi Redis belum tersedia sehingga belum masuk antrean." } });
      throw new ServiceUnavailableException({ message: "Brief tersimpan, tetapi antrean Redis belum tersedia.", taskId: task.id });
    }

    return task;
  }

  async retry(taskId: string) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId }, include: { approvals: { orderBy: { createdAt: "desc" }, take: 1 }, events: { where: { type: "PLAN_READY" }, orderBy: { createdAt: "desc" }, take: 1 } } });
    if (!task) throw new NotFoundException("Tugas tidak ditemukan.");
    if (task.status !== "BLOCKED") throw new BadRequestException("Hanya tugas yang terblokir yang dapat dikirim ulang.");

    const latestApproval = task.approvals[0];
    const resumeExecution = latestApproval?.status === "APPROVED" && latestApproval.action === "APPROVE_WORK_PLAN"
      || latestApproval?.status === "REJECTED" && latestApproval.action === "REVIEW_IMPLEMENTATION"
      || ["APPROVED", "REJECTED"].includes(latestApproval?.status ?? "") && latestApproval?.action === "APPROVE_DESIGN_BRIEF";
    const jobName = resumeExecution ? "execute-task" : "plan-task";
    const retryStatus = resumeExecution ? "IN_PROGRESS" : "QUEUED";
    let planNeedsDesign = false;
    try { planNeedsDesign = (JSON.parse(task.events[0]?.message ?? "null") as { steps?: Array<{ agent?: string }> } | null)?.steps?.some((step) => step.agent === "Mochi") ?? false; } catch { planNeedsDesign = false; }
    const retryDesign = latestApproval?.action === "APPROVE_DESIGN_BRIEF" && latestApproval.status === "REJECTED"
      || latestApproval?.action === "APPROVE_WORK_PLAN" && latestApproval.status === "APPROVED" && planNeedsDesign;
    const retryAgentId = retryDesign ? "mochi" : resumeExecution ? "kiki" : null;
    const retryMessage = retryDesign ? "Brief desain Mochi dikirim ulang ke antrean." : resumeExecution ? "Eksekusi Kiki dikirim ulang ke antrean." : "Tugas dikirim ulang ke antrean Momo.";
    const retryClaimedAt = new Date();
    await this.prisma.$transaction(async (transaction) => {
      const claimed = await transaction.task.updateMany({
        where: { id: task.id, status: "BLOCKED" },
        data: { status: retryStatus, assignedAgentId: retryAgentId, updatedAt: retryClaimedAt },
      });
      if (!claimed.count) throw new BadRequestException("Status tugas sudah berubah. Muat ulang daftar sebelum mencoba lagi.");
      await transaction.taskEvent.create({ data: { taskId: task.id, type: "TASK_REQUEUED", message: retryMessage } });
    });
    try {
      const targetQueue = jobName === "execute-task" ? this.executionQueue : this.agentQueue;
      await targetQueue.add(jobName, { taskId: task.id }, {
        jobId: `${task.id}-retry-${Date.now()}`,
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: { age: 86400, count: 500 },
        removeOnFail: { age: 604800 },
      });
    } catch {
      const reverted = await this.prisma.task.updateMany({ where: { id: task.id, status: retryStatus, updatedAt: retryClaimedAt }, data: { status: "BLOCKED", assignedAgentId: null } });
      if (reverted.count) {
        if (retryAgentId) await this.prisma.agent.updateMany({ where: { id: retryAgentId }, data: { status: "AVAILABLE" } });
        await this.prisma.taskEvent.create({
          data: { taskId: task.id, type: "TASK_BLOCKED", message: "Pengiriman ulang gagal karena antrean Redis tidak tersedia. Pastikan Redis sehat, lalu kirim ulang task ini." },
        });
      }
      throw new ServiceUnavailableException("Redis belum tersedia. Tugas belum dapat dikirim ulang.");
    }
    return { id: task.id, status: retryStatus };
  }

  async cancel(taskId: string) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: { approvals: { where: { status: "PENDING" } } },
    });
    if (!task) throw new NotFoundException("Tugas tidak ditemukan.");
    const cancellableStatuses = ["QUEUED", "PLANNING", "IN_PROGRESS", "WAITING_APPROVAL", "REVIEW", "BLOCKED"] as const;
    if (!(cancellableStatuses as readonly string[]).includes(task.status)) {
      throw new BadRequestException("Tugas ini sudah selesai atau dibatalkan.");
    }

    await this.prisma.$transaction(async (transaction) => {
      const changed = await transaction.task.updateMany({
        where: { id: task.id, status: { in: [...cancellableStatuses] } },
        data: { status: "CANCELLED", assignedAgentId: null },
      });
      if (!changed.count) throw new BadRequestException("Status tugas berubah. Muat ulang daftar lalu coba lagi.");
      await transaction.approval.updateMany({
        where: { taskId: task.id, status: "PENDING" },
        data: { status: "REJECTED", note: "Keputusan dibatalkan oleh pemilik workspace.", decidedAt: new Date() },
      });
      if (task.assignedAgentId) await transaction.agent.updateMany({ where: { id: task.assignedAgentId }, data: { status: "AVAILABLE" } });
      await transaction.taskEvent.create({ data: { taskId: task.id, type: "TASK_CANCELLED", message: ["PLANNING", "IN_PROGRESS"].includes(task.status)
        ? "Tugas aktif dibatalkan. Worker menghentikan panggilan AI aktif bila masih terhubung; perubahan yang sudah tertulis ke worktree terisolasi tetap perlu ditinjau."
        : "Tugas dibatalkan oleh pemilik workspace." } });
    });
    this.cancellations.cancel(task.id);
    return { id: task.id, status: "CANCELLED" };
  }

  async decide(taskId: string, approvalId: string, decision: "APPROVE" | "REJECT", note?: string) {
    const approval = await this.prisma.approval.findFirst({ where: { id: approvalId, taskId }, include: { task: { select: { brief: true } } } });
    if (!approval) throw new NotFoundException("Persetujuan tidak ditemukan untuk tugas ini.");
    if (approval.status !== "PENDING") throw new BadRequestException("Persetujuan ini sudah diputuskan.");

    const approved = decision === "APPROVE";
    const implementationReview = approval.action === "REVIEW_IMPLEMENTATION";
    const designReview = approval.action === "APPROVE_DESIGN_BRIEF";
    const revisionNote = note?.trim();
    if (!approved && !revisionNote) throw new BadRequestException("Tulis catatan perubahan agar Momo tahu bagian yang perlu direvisi.");
    if (approved && !implementationReview && !designReview) {
      const planEvent = await this.prisma.taskEvent.findFirst({ where: { taskId, type: "PLAN_READY" }, orderBy: { createdAt: "desc" } });
      if (planEvent) {
        try {
          const plan = JSON.parse(planEvent.message) as { questions?: string[] };
          if (plan.questions?.length) throw new BadRequestException("Rencana masih memiliki pertanyaan. Pilih 'Minta revisi' dan tulis jawabannya sebelum menyetujui.");
        } catch (error) {
          if (error instanceof BadRequestException) throw error;
        }
      }
    }
    const nextStatus = implementationReview ? (approved ? "COMPLETED" : "IN_PROGRESS") : (approved || designReview ? "IN_PROGRESS" : "QUEUED");
    const eventType = implementationReview
      ? (approved ? "IMPLEMENTATION_APPROVED" : "IMPLEMENTATION_REVISION_REQUESTED")
      : designReview ? (approved ? "DESIGN_BRIEF_APPROVED" : "DESIGN_REVISION_REQUESTED")
        : (approved ? "PLAN_APPROVED" : "PLAN_REVISION_REQUESTED");
    const eventMessage = implementationReview
      ? (approved ? "Hasil implementasi disetujui. Perubahan tetap berada pada branch kerja untuk ditinjau atau digabung secara manual." : `Catatan perubahan implementasi: ${revisionNote}`)
      : designReview
        ? (approved ? "Brief desain Mochi disetujui. Kiki mulai mengerjakan implementasi." : `Catatan revisi brief desain Mochi: ${revisionNote}`)
        : (approved ? "Rencana kerja Momo disetujui. Kiki mulai mengerjakan perubahan pada branch terisolasi." : `Catatan revisi rencana: ${revisionNote}`);
    const decisionUpdatedAt = new Date();
    await this.prisma.$transaction(async (transaction) => {
      const taskChange = await transaction.task.updateMany({
        where: { id: taskId, status: implementationReview ? "REVIEW" : "WAITING_APPROVAL" },
        data: {
          status: nextStatus,
          assignedAgentId: implementationReview && !approved ? "kiki" : null,
          updatedAt: decisionUpdatedAt,
          ...(!approved ? { brief: `${approval.task.brief}\n\nCatatan ${implementationReview ? "perubahan implementasi" : designReview ? "revisi desain" : "revisi rencana"} dari pengguna:\n${revisionNote}` } : {}),
        },
      });
      if (!taskChange.count) throw new BadRequestException("Status tugas berubah. Muat ulang daftar sebelum memutuskan persetujuan.");
      const approvalChange = await transaction.approval.updateMany({
        where: { id: approval.id, taskId, status: "PENDING" },
        data: { status: approved ? "APPROVED" : "REJECTED", note: approved ? undefined : revisionNote, decidedAt: new Date() },
      });
      if (!approvalChange.count) throw new BadRequestException("Persetujuan ini sudah diputuskan.");
      await transaction.taskEvent.create({ data: { taskId, type: eventType, message: eventMessage } });
    });
    if (implementationReview && approved) {
      await this.prisma.agent.updateMany({ where: { id: "kiki" }, data: { status: "AVAILABLE" } });
    }

    const shouldQueue = !implementationReview || !approved;
    if (shouldQueue) {
      const jobName = implementationReview || approved || designReview ? "execute-task" : "plan-task";
      try {
        const targetQueue = jobName === "execute-task" ? this.executionQueue : this.agentQueue;
        await targetQueue.add(jobName, { taskId }, {
          jobId: `${taskId}-${jobName}-${Date.now()}`,
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: { age: 86400, count: 500 },
          removeOnFail: { age: 604800 },
        });
      } catch {
        const blocked = await this.prisma.task.updateMany({ where: { id: taskId, status: nextStatus, updatedAt: decisionUpdatedAt }, data: { status: "BLOCKED", assignedAgentId: null } });
        if (blocked.count) {
          if (jobName === "execute-task") await this.prisma.agent.updateMany({ where: { id: "kiki" }, data: { status: "AVAILABLE" } });
          await this.prisma.taskEvent.create({ data: { taskId, type: "QUEUE_UNAVAILABLE", message: "Keputusan tersimpan, tetapi Redis belum tersedia sehingga agen belum dapat melanjutkan." } });
        }
        throw new ServiceUnavailableException("Keputusan tersimpan, tetapi Redis belum tersedia.");
      }
    }
    return { taskId, status: nextStatus };
  }
}
