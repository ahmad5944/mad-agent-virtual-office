import { Controller, Get, Post } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import type { Queue } from "bullmq";
import { getAiProviderConfig } from "./config/ai-config.js";
import { PrismaService } from "./prisma/prisma.service.js";

async function checkWithTimeout(check: Promise<unknown>, timeoutMs = 2500) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      check,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("health check timeout")), timeoutMs); }),
    ]);
    return "ok" as const;
  } catch {
    return "unavailable" as const;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

@Controller("health")
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue("agent-runs") private readonly agentRunsQueue: Queue,
  ) {}

  @Get()
  async getHealth() {
    const [database, redis] = await Promise.all([
      checkWithTimeout(this.prisma.$queryRaw`SELECT 1`),
      checkWithTimeout(this.agentRunsQueue.client.then((client) => client.get("mad-virtual-intellegent:health-check"))),
    ]);
    return {
      status: database === "ok" && redis === "ok" ? "ok" : "degraded",
      service: "mad-virtual-intellegent-api",
      dependencies: { database, redis },
      checkedAt: new Date().toISOString(),
    };
  }
}

@Controller("settings/ai")
export class AiSettingsController {
  @Get()
  getAiSettings() {
    const provider = getAiProviderConfig();
    const safeUrl = (rawValue: string) => {
      try {
        const parsed = new URL(rawValue);
        return `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/$/, "")}`;
      } catch {
        return "Invalid endpoint URL";
      }
    };
    return {
      providerConfigured: Boolean(provider.apiKey),
      planning: {
        model: provider.model,
        baseUrl: safeUrl(provider.baseUrl),
      },
      implementation: {
        model: provider.model,
        baseUrl: safeUrl(provider.baseUrl),
      },
      keyName: "OPENAI_API_KEY",
      localOnly: true,
    };
  }

  @Post("check")
  async checkAiProviders() {
    const { baseUrl, model, apiKey } = getAiProviderConfig();
    if (!apiKey) return { checkedAt: new Date().toISOString(), planning: { status: "not_configured" }, implementation: { status: "not_configured" } };

    let result: { status: "ok" | "error" | "unreachable"; model: string; httpStatus?: number };
    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ model, max_tokens: 2, messages: [{ role: "user", content: "Reply with OK." }] }),
      });
      result = { status: response.ok ? "ok" : "error", model, httpStatus: response.status };
    } catch {
      result = { status: "unreachable", model };
    };

    return { checkedAt: new Date().toISOString(), planning: result, implementation: result };
  }
}
