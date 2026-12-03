import { Transform } from "class-transformer";
import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class CreateTaskDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  title?: string;

  @IsString()
  @MinLength(8)
  @MaxLength(20000)
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  brief!: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  projectName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  projectId?: string;
}
