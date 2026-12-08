import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";

@Injectable()
export class AgentsService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const [agents, tasks] = await Promise.all([
      this.prisma.agent.findMany({ orderBy: { createdAt: "asc" } }),
      this.prisma.task.findMany({
        where: {
          OR: [
            { status: { in: ["PLANNING", "IN_PROGRESS"] }, assignedAgentId: { not: null } },
            { status: { in: ["WAITING_APPROVAL", "REVIEW"] }, approvals: { some: { status: "PENDING" } } },
          ],
        },
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          title: true,
          status: true,
          assignedAgentId: true,
          project: { select: { name: true } },
          approvals: { where: { status: "PENDING" }, orderBy: { createdAt: "desc" }, take: 1, select: { action: true } },
        },
      }),
    ]);

    return agents.map((agent) => {
      const activeTask = tasks.find((task) => task.assignedAgentId === agent.id) ?? null;
      const approvalTask = activeTask ? null : tasks.find((task) => {
        const action = task.approvals[0]?.action;
        return action === "APPROVE_WORK_PLAN" ? agent.id === "momo"
          : action === "APPROVE_DESIGN_BRIEF" ? agent.id === "mochi"
            : action === "REVIEW_IMPLEMENTATION" ? agent.id === "kiki"
              : false;
      }) ?? null;
      const currentTask = activeTask ?? approvalTask;
      const approvalAction = approvalTask?.approvals[0]?.action ?? null;
      const status = approvalTask
        ? "WAITING"
        : activeTask
          ? activeTask.assignedAgentId === "chiko" ? "REVIEWING" : "WORKING"
        : agent.status === "PAUSED" ? "PAUSED" : "AVAILABLE";
      return { ...agent, status, currentTask, approvalAction };
    });
  }
}
