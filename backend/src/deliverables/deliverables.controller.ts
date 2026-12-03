import { Controller, Get, Query } from "@nestjs/common";
import { DeliverablesService } from "./deliverables.service.js";

@Controller("deliverables")
export class DeliverablesController {
  constructor(private readonly deliverables: DeliverablesService) {}

  @Get()
  list(
    @Query("projectId") projectId?: string,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string,
  ) {
    return this.deliverables.list({ projectId, page, pageSize });
  }
}
