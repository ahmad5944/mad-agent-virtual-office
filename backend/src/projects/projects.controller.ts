import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { CreateProjectDto } from "./create-project.dto.js";
import { UpdateProjectStatusDto } from "./update-project-status.dto.js";
import { ProjectsService } from "./projects.service.js";

@Controller("projects")
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  list() {
    return this.projects.list();
  }

  @Get("pick-folder")
  chooseRepositoryFolder() {
    return this.projects.chooseRepositoryFolder();
  }

  @Get(":projectId/repository-status")
  repositoryStatus(@Param("projectId") projectId: string) {
    return this.projects.repositoryStatus(projectId);
  }

  @Post()
  create(@Body() input: CreateProjectDto) {
    return this.projects.create(input);
  }

  @Patch(":projectId/status")
  updateStatus(@Param("projectId") projectId: string, @Body() input: UpdateProjectStatusDto) {
    return this.projects.updateStatus(projectId, input.status);
  }
}
