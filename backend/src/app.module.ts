import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { AgentsModule } from "./agents/agents.module.js";
import { DeliverablesModule } from "./deliverables/deliverables.module.js";
import { AiSettingsController } from "./health.controller.js";
import { PrismaModule } from "./prisma/prisma.module.js";
import { ProjectsModule } from "./projects/projects.module.js";
import { ReportsModule } from "./reports/reports.module.js";
import { TasksModule } from "./tasks/tasks.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: [".env", "backend/.env"] }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>("REDIS_HOST", "localhost"),
          port: Number(config.get<string>("REDIS_PORT", "6379")),
        },
      }),
    }),
    PrismaModule,
    AgentsModule,
    DeliverablesModule,
    ProjectsModule,
    ReportsModule,
    TasksModule,
  ],
  controllers: [AiSettingsController],
})
export class AppModule {}
