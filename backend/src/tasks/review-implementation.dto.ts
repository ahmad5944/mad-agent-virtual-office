import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";

export class ReviewImplementationDto {
  @IsIn(["ACCEPT", "REQUEST_CHANGES"])
  decision!: "ACCEPT" | "REQUEST_CHANGES";

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  note?: string;
}
