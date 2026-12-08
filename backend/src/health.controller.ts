import { BadRequestException, Body, Controller, ForbiddenException, Get, Post, Req } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import type { Queue } from "bullmq";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";
import { getAiProviderConfig } from "./config/ai-config.js";
import { PrismaService } from "./prisma/prisma.service.js";

class UpdateAiSettingsDto {
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  baseUrl!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9._/:+-]{1,120}$/)
  model!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[^\r\n]{1,512}$/)
  apiKey?: string;
}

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

  @Post()
  async updateAiSettings(
    @Body() body: UpdateAiSettingsDto,
    @Req() request: { socket?: { remoteAddress?: string } },
  ) {
    const remoteAddress = request.socket?.remoteAddress?.replace(/^::ffff:/, "");
    if (remoteAddress !== "127.0.0.1" && remoteAddress !== "::1") {
      throw new ForbiddenException("Pengaturan AI hanya dapat diubah dari komputer lokal.");
    }

    let endpoint: URL;
    try {
      endpoint = new URL(body.baseUrl.trim());
    } catch {
      throw new BadRequestException("Endpoint harus berupa URL HTTP(S) yang valid.");
    }
    if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
      throw new BadRequestException("Endpoint harus berupa URL HTTP(S) tanpa kredensial, query, atau fragment.");
    }

    const envPath = resolve(dirname(fileURLToPath(import.meta.url)), "../.env");
    let contents = await readFile(envPath, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return "";
      throw error;
    });
    const values: Record<string, string> = {
      AI_BASE_URL: endpoint.toString().replace(/\/$/, ""),
      AI_MODEL: body.model.trim(),
    };
    const apiKey = body.apiKey?.trim();
    if (apiKey) values.OPENAI_API_KEY = apiKey;

    for (const [key, value] of Object.entries(values)) {
      const line = `${key}=${JSON.stringify(value)}`;
      const matcher = new RegExp(`^\\s*${key}\\s*=.*$`, "m");
      contents = matcher.test(contents) ? contents.replace(matcher, line) : `${contents}${contents && !contents.endsWith("\n") ? "\n" : ""}${line}\n`;
    }
    await writeFile(envPath, contents, { encoding: "utf8", mode: 0o600 });

    process.env.AI_BASE_URL = values.AI_BASE_URL;
    process.env.AI_MODEL = values.AI_MODEL;
    if (apiKey) process.env.OPENAI_API_KEY = apiKey;
    return this.getAiSettings();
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
