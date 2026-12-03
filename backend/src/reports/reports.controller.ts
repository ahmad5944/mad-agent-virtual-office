import { Controller, Get, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { ReportsService } from "./reports.service.js";

@Controller("reports")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get("summary")
  summary(@Query() filters: { projectId?: string; from?: string; to?: string }) {
    return this.reports.summary(filters);
  }

  @Get("tasks.csv")
  async exportTasks(@Query() filters: { projectId?: string; from?: string; to?: string }, @Res() response: Response) {
    const csv = await this.reports.exportTasksCsv(filters);
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader("Content-Disposition", 'attachment; filename="mad-virtual-intellegent-tasks.csv"');
    response.send(`\uFEFF${csv}`);
  }
}
