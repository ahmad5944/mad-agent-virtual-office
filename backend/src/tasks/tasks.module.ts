import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { TasksController } from "./tasks.controller.js";
import { TasksService } from "./tasks.service.js";
import { TaskExecutorProcessor } from "./task-executor.processor.js";
import { TaskPlannerProcessor } from "./task-planner.processor.js";
import { HealthController } from "../health.controller.js";
import { TaskCancellationRegistry } from "./task-cancellation.registry.js";
import { TaskRecoveryService } from "./task-recovery.service.js";
import { WorkerStartupGate } from "./worker-startup.gate.js";

@Module({
  imports: [BullModule.registerQueue({ name: "agent-runs" }, { name: "agent-executions" })],
  controllers: [TasksController, HealthController],
  providers: [TasksService, TaskPlannerProcessor, TaskExecutorProcessor, TaskCancellationRegistry, TaskRecoveryService, WorkerStartupGate],
})
export class TasksModule {}
