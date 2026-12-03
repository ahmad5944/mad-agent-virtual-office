import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";

const statuses = ["DRAFT", "QUEUED", "PLANNING", "IN_PROGRESS", "WAITING_APPROVAL", "APPROVED", "REVIEW", "COMPLETED", "BLOCKED", "CANCELLED"] as const;

type ReportFilters = { projectId?: string; from?: string; to?: string };

function taskCreatedAtFilter({ from, to }: ReportFilters) {
  const parseDate = (value: string | undefined, label: string) => {
    if (!value) return undefined;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException(`${label} harus memakai format YYYY-MM-DD.`);
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new BadRequestException(`${label} bukan tanggal yang valid.`);
    return date;
  };
  const start = parseDate(from, "Tanggal mulai");
  const end = parseDate(to, "Tanggal akhir");
  if (start && end && start > end) throw new BadRequestException("Tanggal mulai harus sebelum atau sama dengan tanggal akhir.");
  return start || end ? { createdAt: { ...(start ? { gte: start } : {}), ...(end ? { lt: new Date(end.getTime() + 86_400_000) } : {}) } } : {};
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(filters: ReportFilters = {}) {
    const taskDateFilter = taskCreatedAtFilter(filters);
    const projects = await this.prisma.project.findMany({
      where: { workspace: { slug: "ahmad-workspace" }, ...(filters.projectId ? { id: filters.projectId } : {}) },
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, status: true, _count: { select: { tasks: true } } },
    });
    const projectIds = projects.map((project) => project.id);
    const grouped = projectIds.length
      ? await this.prisma.task.groupBy({ by: ["projectId", "status"], where: { projectId: { in: projectIds }, ...taskDateFilter }, _count: { _all: true } })
      : [];
    const usageEvents = projectIds.length ? await this.prisma.taskEvent.findMany({
      where: { type: "AI_USAGE_RECORDED", task: { projectId: { in: projectIds }, ...taskDateFilter } },
      select: { message: true, task: { select: { projectId: true } } },
    }) : [];
    const byStatus = Object.fromEntries(statuses.map((status) => [status, 0])) as Record<string, number>;
    const projectStatus = new Map<string, Record<string, number>>();
    const usageByAgent = new Map<string, { calls: number; reportedCalls: number; promptTokens: number; completionTokens: number; totalTokens: number; models: Set<string> }>();
    const aiUsage = { calls: 0, reportedCalls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    const usageByProject = new Map<string, { calls: number; reportedCalls: number; promptTokens: number; completionTokens: number; totalTokens: number }>();
    for (const row of grouped) {
      byStatus[row.status] += row._count._all;
      const current = projectStatus.get(row.projectId) ?? Object.fromEntries(statuses.map((status) => [status, 0]));
      current[row.status] = row._count._all;
      projectStatus.set(row.projectId, current);
    }
    for (const event of usageEvents) {
      try {
        const usage = JSON.parse(event.message) as { agentId?: unknown; model?: unknown; promptTokens?: unknown; completionTokens?: unknown; totalTokens?: unknown; reported?: unknown };
        if (typeof usage.agentId !== "string") continue;
        const tokens = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : 0;
        const promptTokens = tokens(usage.promptTokens);
        const completionTokens = tokens(usage.completionTokens);
        const totalTokens = tokens(usage.totalTokens);
        const current = usageByAgent.get(usage.agentId) ?? { calls: 0, reportedCalls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, models: new Set<string>() };
        current.calls += 1;
        if (usage.reported === true) current.reportedCalls += 1;
        current.promptTokens += promptTokens;
        current.completionTokens += completionTokens;
        current.totalTokens += totalTokens;
        if (typeof usage.model === "string") current.models.add(usage.model);
        usageByAgent.set(usage.agentId, current);
        aiUsage.calls += 1;
        if (usage.reported === true) aiUsage.reportedCalls += 1;
        aiUsage.promptTokens += promptTokens;
        aiUsage.completionTokens += completionTokens;
        aiUsage.totalTokens += totalTokens;
        const projectUsage = usageByProject.get(event.task.projectId) ?? { calls: 0, reportedCalls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 };
        projectUsage.calls += 1;
        if (usage.reported === true) projectUsage.reportedCalls += 1;
        projectUsage.promptTokens += promptTokens;
        projectUsage.completionTokens += completionTokens;
        projectUsage.totalTokens += totalTokens;
        usageByProject.set(event.task.projectId, projectUsage);
      } catch {
        // Abaikan event usage lama atau rusak agar laporan task tetap tersedia.
      }
    }

    return {
      total: Object.values(byStatus).reduce((sum, count) => sum + count, 0),
      byStatus,
      projects: projects.map((project) => ({
        id: project.id,
        name: project.name,
        status: project.status,
        total: Object.values(projectStatus.get(project.id) ?? {}).reduce((sum, count) => sum + count, 0),
        byStatus: projectStatus.get(project.id) ?? Object.fromEntries(statuses.map((status) => [status, 0])),
        aiUsage: usageByProject.get(project.id) ?? { calls: 0, reportedCalls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      })),
      aiUsage: {
        ...aiUsage,
        byAgent: [...usageByAgent.entries()].map(([agentId, usage]) => ({ ...usage, agentId, models: [...usage.models].sort() })).sort((left, right) => right.totalTokens - left.totalTokens),
      },
      generatedAt: new Date().toISOString(),
    };
  }

  async exportTasksCsv(filters: ReportFilters = {}) {
    const taskDateFilter = taskCreatedAtFilter(filters);
    const tasks = await this.prisma.task.findMany({
      where: { project: { workspace: { slug: "ahmad-workspace" }, ...(filters.projectId ? { id: filters.projectId } : {}) }, ...taskDateFilter },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        title: true,
        brief: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        project: { select: { name: true } },
        events: { where: { type: "AI_USAGE_RECORDED" }, select: { message: true } },
      },
    });
    const cell = (value: unknown) => {
      const text = String(value ?? "");
      const safeText = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
      return `"${safeText.replace(/"/g, '""')}"`;
    };
    const rows = [
      ["Project", "Judul", "Status", "Brief", "AI Calls", "AI Calls Dengan Token", "AI Prompt Token", "AI Completion Token", "AI Total Token", "Dibuat", "Diperbarui"],
      ...tasks.map((task) => {
        const usage = task.events.reduce((current, event) => {
          try {
            const record = JSON.parse(event.message) as { promptTokens?: unknown; completionTokens?: unknown; totalTokens?: unknown; reported?: unknown };
            const tokens = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : 0;
            current.calls += 1;
            if (record.reported === true) current.reportedCalls += 1;
            current.promptTokens += tokens(record.promptTokens);
            current.completionTokens += tokens(record.completionTokens);
            current.totalTokens += tokens(record.totalTokens);
          } catch {
            // Event usage rusak tidak boleh membuat ekspor laporan gagal.
          }
          return current;
        }, { calls: 0, reportedCalls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 });
        return [task.project.name, task.title, task.status, task.brief, usage.calls, usage.reportedCalls, usage.promptTokens, usage.completionTokens, usage.totalTokens, task.createdAt.toISOString(), task.updatedAt.toISOString()];
      }),
    ];
    return rows.map((row) => row.map(cell).join(",")).join("\r\n");
  }
}
