import { IsIn } from "class-validator";

export class UpdateProjectStatusDto {
  @IsIn(["ACTIVE", "PAUSED"])
  status!: "ACTIVE" | "PAUSED";
}
