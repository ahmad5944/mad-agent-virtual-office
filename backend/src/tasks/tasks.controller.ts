import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { CreateTaskDto } from "./create-task.dto.js";
import { DecideApprovalDto } from "./decide-approval.dto.js";
import { ReviewImplementationDto } from "./review-implementation.dto.js";
import { TasksService } from "./tasks.service.js";

@Controller("tasks")
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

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

  @Post(":taskId/worktree")
  prepareWorktree(@Param("taskId") taskId: string) {
    return this.tasks.prepareWorktree(taskId);
  }

  @Post(":taskId/execute")
  execute(@Param("taskId") taskId: string) {
    return this.tasks.execute(taskId);
  }

  @Post(":taskId/review")
  reviewImplementation(@Param("taskId") taskId: string, @Body() input: ReviewImplementationDto) {
    return this.tasks.reviewImplementation(taskId, input.decision, input.note);
  }

  @Post(":taskId/approvals/:approvalId/decision")
  decide(
    @Param("taskId") taskId: string,
    @Param("approvalId") approvalId: string,
    @Body() input: DecideApprovalDto,
  ) {
    return this.tasks.decide(taskId, approvalId, input.decision);
  }
}
