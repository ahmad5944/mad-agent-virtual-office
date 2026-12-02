import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class CreateTaskDto {
  @IsString()
  @MinLength(8)
  @MaxLength(12000)
  brief!: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  projectName?: string;

  @IsOptional()
  @IsString()
  projectId?: string;
}
