import { Module } from "@nestjs/common";
import { DeliverablesController } from "./deliverables.controller.js";
import { DeliverablesService } from "./deliverables.service.js";

@Module({ controllers: [DeliverablesController], providers: [DeliverablesService] })
export class DeliverablesModule {}
