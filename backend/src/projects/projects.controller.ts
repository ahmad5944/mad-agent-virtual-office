import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { CreateProjectDto } from "./create-project.dto.js";
import { ProjectsService } from "./projects.service.js";

@Controller("projects")
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  list() {
    return this.projects.list();
  }

  @Get(":projectId/repository-status")
  repositoryStatus(@Param("projectId") projectId: string) {
    return this.projects.repositoryStatus(projectId);
  }

  @Post()
  create(@Body() input: CreateProjectDto) {
    return this.projects.create(input);
  }
}
