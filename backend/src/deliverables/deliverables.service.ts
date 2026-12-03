import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";

@Injectable()
export class DeliverablesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(input: { projectId?: string; page?: string; pageSize?: string }) {
    const page = Math.max(1, Math.min(100_000, Number.parseInt(input.page ?? "1", 10) || 1));
    const pageSize = Math.max(1, Math.min(50, Number.parseInt(input.pageSize ?? "20", 10) || 20));
    const where = {
      task: {
        project: {
          workspace: { slug: "ahmad-workspace" },
          ...(input.projectId ? { id: input.projectId } : {}),
        },
      },
    };
    const [total, data] = await Promise.all([
      this.prisma.deliverable.count({ where }),
      this.prisma.deliverable.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          task: { select: { id: true, title: true, status: true, project: { select: { id: true, name: true } } } },
        },
      }),
    ]);
    return { data, total, page, pageSize, pageCount: Math.ceil(total / pageSize) };
  }
}
