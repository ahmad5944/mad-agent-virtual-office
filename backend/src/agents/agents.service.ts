import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";

@Injectable()
export class AgentsService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.agent.findMany({
      orderBy: { createdAt: "asc" },
      include: {
        tasks: {
          where: { status: { in: ["PLANNING", "IN_PROGRESS", "REVIEW"] } },
          orderBy: { updatedAt: "desc" },
          take: 1,
          select: { id: true, title: true, status: true, assignedAgentId: true, project: { select: { name: true } } },
        },
      },
    }).then((records) => records.map(({ tasks, ...agent }) => {
      const currentTask = tasks[0] ?? null;
      const status = currentTask
        ? currentTask.assignedAgentId === "chiko" ? "REVIEWING" : "WORKING"
        : agent.status === "PAUSED" ? "PAUSED" : "AVAILABLE";
      return { ...agent, status, currentTask };
    }));
  }
}
