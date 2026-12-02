import { InjectQueue } from "@nestjs/bullmq";
import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Queue } from "bullmq";
import { PrismaService } from "../prisma/prisma.service.js";
import { CreateTaskDto } from "./create-task.dto.js";

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue("agent-runs") private readonly agentQueue: Queue,
  ) {}

  list() {
    return this.prisma.task.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        project: { select: { id: true, name: true } },
        assignedAgent: { select: { id: true, name: true, role: true } },
        events: { orderBy: { createdAt: "desc" }, take: 5 },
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
