import { Transform } from "class-transformer";
import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class CreateProjectDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  repositoryUrl?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  repositoryPath!: string;
}
