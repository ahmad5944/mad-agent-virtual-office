import { IsIn } from "class-validator";

export class DecideApprovalDto {
  @IsIn(["APPROVE", "REJECT"])
  decision!: "APPROVE" | "REJECT";
}
