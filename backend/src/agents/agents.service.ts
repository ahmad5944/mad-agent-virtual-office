import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";

@Injectable()
export class AgentsService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const [agents, tasks] = await Promise.all([
      this.prisma.agent.findMany({ orderBy: { createdAt: "asc" } }),
      this.prisma.task.findMany({
        where: { status: { in: ["PLANNING", "IN_PROGRESS", "REVIEW"] }, assignedAgentId: { not: null } },
        orderBy: { updatedAt: "desc" },
        select: { id: true, title: true, status: true, assignedAgentId: true, project: { select: { name: true } } },
      }),
    ]);

    return agents.map((agent) => {
      const currentTask = tasks.find((task) => task.assignedAgentId === agent.id) ?? null;
      const status = currentTask
        ? currentTask.assignedAgentId === "chiko" ? "REVIEWING" : "WORKING"
        : agent.status === "PAUSED" ? "PAUSED" : "AVAILABLE";
      return { ...agent, status, currentTask };
    });
  }
}
