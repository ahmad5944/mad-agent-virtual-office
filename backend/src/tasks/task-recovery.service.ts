import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { Queue } from "bullmq";
import { PrismaService } from "../prisma/prisma.service.js";
import { WorkerStartupGate } from "./worker-startup.gate.js";

@Injectable()
export class TaskRecoveryService implements OnApplicationBootstrap {
  private readonly logger = new Logger(TaskRecoveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gate: WorkerStartupGate,
    @InjectQueue("agent-runs") private readonly agentQueue: Queue,
    @InjectQueue("agent-executions") private readonly executionQueue: Queue,
  ) {}

  async onApplicationBootstrap() {
    try {
      await this.recoverInterruptedTasks();
      await this.requeueOrphanedTasks();
    } catch (error) {
      this.logger.error(`Startup recovery could not complete; API will start in degraded mode: ${error instanceof Error ? error.message : "database or queue unavailable"}`);
    } finally {
      this.gate.open();
    }
  }

  private async recoverInterruptedTasks() {
    const interrupted = await this.prisma.task.findMany({
      where: {
        project: { workspace: { slug: "ahmad-workspace" } },
        status: { in: ["PLANNING", "IN_PROGRESS"] },
      },
      select: { id: true, status: true },
    });
    if (!interrupted.length) return;

    let recovered = 0;
    await this.prisma.$transaction(async (transaction) => {
      for (const task of interrupted) {
        const changed = await transaction.task.updateMany({
          where: { id: task.id, status: task.status },
          data: { status: "BLOCKED", assignedAgentId: null },
        });
        if (!changed.count) continue;
        recovered += 1;
        await transaction.taskEvent.create({
          data: {
            taskId: task.id,
            type: "TASK_RECOVERED_AFTER_RESTART",
            message: `Task ditemukan pada tahap ${task.status} saat API mulai ulang. Task ditahan agar tidak mengulang panggilan AI atau perubahan kode secara otomatis. Periksa timeline/worktree, lalu kirim ulang jika aman.`,
          },
        });
      }
    });
    if (recovered) this.logger.warn(`Marked ${recovered} interrupted task(s) as blocked for owner review.`);
  }

  private async requeueOrphanedTasks() {
    let knownTaskIds: Set<string>;
    try {
      const [planningJobs, executionJobs] = await Promise.all([
        this.agentQueue.getJobs(["waiting", "active", "delayed", "prioritized"]),
        this.executionQueue.getJobs(["waiting", "active", "delayed", "prioritized"]),
      ]);
      knownTaskIds = new Set([...planningJobs, ...executionJobs].map((job) => job.data?.taskId).filter((id): id is string => typeof id === "string"));
    } catch (error) {
      this.logger.warn(`Could not inspect Redis queues during startup recovery: ${error instanceof Error ? error.message : "Redis unavailable"}`);
      return;
    }

    const queued = await this.prisma.task.findMany({
      where: { project: { workspace: { slug: "ahmad-workspace" } }, status: "QUEUED" },
      select: { id: true },
    });
    for (const task of queued) {
      if (knownTaskIds.has(task.id)) continue;
      try {
        await this.agentQueue.add("plan-task", { taskId: task.id }, {
          jobId: `${task.id}-startup-recovery-${Date.now().toString(36)}`,
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: { age: 86400, count: 500 },
          removeOnFail: { age: 604800 },
        });
        try {
          await this.prisma.taskEvent.create({
            data: { taskId: task.id, type: "TASK_REQUEUED_AFTER_RESTART", message: "Task antre tidak memiliki job Redis saat startup dan dimasukkan kembali ke antrean planning." },
          });
        } catch (error) {
          this.logger.warn(`Task ${task.id} was requeued but its timeline event could not be saved: ${error instanceof Error ? error.message : "database unavailable"}`);
        }
        this.logger.warn(`Requeued orphaned task ${task.id} after startup.`);
      } catch (error) {
        this.logger.warn(`Could not requeue task ${task.id}: ${error instanceof Error ? error.message : "Redis unavailable"}`);
      }
    }
  }
}
