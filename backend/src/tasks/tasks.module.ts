import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { ProjectsModule } from "../projects/projects.module.js";
import { TasksController } from "./tasks.controller.js";
import { TasksService } from "./tasks.service.js";
import { TaskPlannerProcessor } from "./task-planner.processor.js";

@Module({
  imports: [BullModule.registerQueue({ name: "agent-runs" }), ProjectsModule],
  controllers: [TasksController],
  providers: [TasksService, TaskPlannerProcessor],
})
export class TasksModule {}
