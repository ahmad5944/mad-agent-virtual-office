import { Controller, Get } from "@nestjs/common";
import { AgentsService } from "./agents.service.js";

@Controller("agents")
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Get()
  list() {
    return this.agents.list();
  }
}
