import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { CreateTaskDto } from "./create-task.dto.js";
import { DecideApprovalDto } from "./decide-approval.dto.js";
import { TasksService } from "./tasks.service.js";

@Controller("tasks")
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get("search")
  search(
    @Query("projectId") projectId?: string,
    @Query("q") query?: string,
    @Query("status") status?: string,
    @Query("taskId") taskId?: string,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string,
  ) {
    return this.tasks.search({ projectId, query, status, taskId, page, pageSize });
  }

  @Get("actionable")
  actionable(@Query("projectId") projectId?: string) {
    return this.tasks.actionable(projectId);
  }

  @Get()
  list() {
    return this.tasks.list();
  }

  @Post()
  create(@Body() input: CreateTaskDto) {
    return this.tasks.create(input);
  }

  @Post(":taskId/retry")
  retry(@Param("taskId") taskId: string) {
    return this.tasks.retry(taskId);
  }

  @Post(":taskId/cancel")
  cancel(@Param("taskId") taskId: string) {
    return this.tasks.cancel(taskId);
  }

  @Post(":taskId/approvals/:approvalId/decision")
  decide(
    @Param("taskId") taskId: string,
    @Param("approvalId") approvalId: string,
    @Body() input: DecideApprovalDto,
  ) {
    return this.tasks.decide(taskId, approvalId, input.decision, input.note);
  }
}
