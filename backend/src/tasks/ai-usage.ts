import { Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";

export type ProviderUsage = {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  input_tokens?: number;
  output_tokens?: number;
};

export async function recordAiUsage(
  prisma: PrismaService,
  logger: Logger,
  taskId: string,
  agentId: string,
  model: string,
  usage?: ProviderUsage | null,
) {
  const promptTokens = usage?.prompt_tokens ?? usage?.input_tokens;
  const completionTokens = usage?.completion_tokens ?? usage?.output_tokens;
  const hasPromptTokens = Number.isSafeInteger(promptTokens) && (promptTokens ?? -1) >= 0;
  const hasCompletionTokens = Number.isSafeInteger(completionTokens) && (completionTokens ?? -1) >= 0;
  const hasTotalTokens = Number.isSafeInteger(usage?.total_tokens) && (usage?.total_tokens ?? -1) >= 0;
  const prompt = hasPromptTokens ? promptTokens! : 0;
  const completion = hasCompletionTokens ? completionTokens! : 0;
  const totalTokens = hasTotalTokens
    ? usage!.total_tokens!
    : prompt + completion;
  const record = {
    agentId,
    model,
    promptTokens: prompt,
    completionTokens: completion,
    totalTokens,
    reported: hasPromptTokens || hasCompletionTokens || hasTotalTokens,
  };
  try {
    await prisma.taskEvent.create({ data: { taskId, type: "AI_USAGE_RECORDED", message: JSON.stringify(record) } });
  } catch (error) {
    logger.warn(`Could not record AI token usage for ${taskId}/${agentId}: ${error instanceof Error ? error.message : "database unavailable"}`);
  }
}
