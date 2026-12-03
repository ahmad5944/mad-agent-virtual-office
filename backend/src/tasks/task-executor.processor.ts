import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Injectable, Logger } from "@nestjs/common";
import { Job } from "bullmq";
import { z } from "zod";
import { execFile as execFileCallback } from "node:child_process";
import { lstat, mkdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { getAiProviderConfig } from "../config/ai-config.js";
import { assertWorktreeOutsideRepository, getConfiguredWorktreeRoot, resolvePathThroughExistingParents } from "../config/worktree-path.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { TaskCancellationRegistry } from "./task-cancellation.registry.js";
import { WorkerStartupGate } from "./worker-startup.gate.js";
import { recordAiUsage } from "./ai-usage.js";
import type { ProviderUsage } from "./ai-usage.js";

const execFile = promisify(execFileCallback);
const ProposedChanges = z.object({
  summary: z.string().min(1).max(4000),
  files: z.array(z.object({ path: z.string().min(1).max(240), content: z.string().max(40_000) })).min(1).max(12),
});
const QAReview = z.object({
  summary: z.string().min(1).max(4000),
  findings: z.array(z.object({
    severity: z.enum(["BLOCKER", "MAJOR", "MINOR", "INFO"]),
    file: z.string().max(240),
    issue: z.string().min(1).max(1500),
    suggestion: z.string().max(1500),
  })).max(20),
});
const DevOpsReview = z.object({
  summary: z.string().min(1).max(3000),
  readiness: z.enum(["READY", "NEEDS_ATTENTION"]),
  checklist: z.array(z.object({
    area: z.string().min(1).max(160),
    status: z.enum(["READY", "NEEDS_WORK", "NOT_APPLICABLE"]),
    detail: z.string().min(1).max(1200),
    recommendation: z.string().max(1200),
  })).max(15),
});
const DesignBrief = z.object({
  summary: z.string().min(1).max(3000),
  userFlows: z.array(z.string()).max(8),
  screens: z.array(z.object({ name: z.string().min(1).max(160), purpose: z.string().max(500), keyElements: z.array(z.string()).max(10) })).max(10),
  visualDirection: z.string().max(2000),
  responsiveNotes: z.array(z.string()).max(8),
  accessibilityNotes: z.array(z.string()).max(8),
});
const allowedExtensions = new Set([".ts", ".tsx", ".js", ".jsx", ".py", ".php", ".cs", ".cshtml", ".razor", ".java", ".kt", ".go", ".rs", ".rb", ".swift", ".dart", ".vue", ".svelte", ".prisma", ".sql", ".graphql", ".gql", ".xml", ".html", ".css", ".scss", ".md"]);
const excludedPath = /(^|\/)(\.git|node_modules|dist|build|coverage|\.next|\.venv|vendor)(\/|$)|(^|\/)(\.env[^/]*|[^/]*(secret|credential|token)[^/]*|package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/i;
const leakedSecretPatterns = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\bAKIA[A-Z0-9]{16}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+\/-]{20,}/gi,
];

function redactSecrets(content: string) {
  return leakedSecretPatterns.reduce((redacted, pattern) => redacted.replace(pattern, "[SECRET REDACTED]"), content);
}

function containsSecret(content: string) {
  return leakedSecretPatterns.some((pattern) => new RegExp(pattern.source, pattern.flags.replace("g", "")).test(content));
}

@Injectable()
@Processor("agent-executions", { concurrency: 1 })
export class TaskExecutorProcessor extends WorkerHost {
  private readonly logger = new Logger(TaskExecutorProcessor.name);

  constructor(private readonly prisma: PrismaService, private readonly cancellations: TaskCancellationRegistry, private readonly gate: WorkerStartupGate) { super(); }

  async process(job: Job<{ taskId: string }>) {
    await this.gate.waitUntilReady();
    if (job.name !== "execute-task") return;
    const task = await this.prisma.task.findUnique({ where: { id: job.data.taskId }, include: { project: true, events: { where: { type: { in: ["PLAN_READY", "IMPLEMENTATION_READY", "DESIGN_BRIEF_READY"] } }, orderBy: { createdAt: "desc" }, take: 20 }, approvals: { orderBy: { createdAt: "desc" }, take: 5 } } });
    if (!task || task.status !== "IN_PROGRESS") return;

    const cancellation = this.cancellations.begin(task.id);
    if (!cancellation) return;
    let worktree = "";
    let branch = "";
    try {
      if (!(await this.isInProgress(task.id))) return;
      const { baseUrl, model, apiKey } = getAiProviderConfig();
      if (!apiKey) throw new Error("OPENAI_API_KEY belum dikonfigurasi.");
      if (!task.project.repositoryPath) throw new Error("Project belum memiliki folder repository lokal.");
      if (!isAbsolute(task.project.repositoryPath)) throw new Error("Path folder project harus berupa absolute path.");

      const root = await realpath(resolve(task.project.repositoryPath));
      const configuredWorktreeBase = getConfiguredWorktreeRoot();
      assertWorktreeOutsideRepository(root, configuredWorktreeBase);
      assertWorktreeOutsideRepository(root, resolvePathThroughExistingParents(configuredWorktreeBase));
      const planEvent = task.events.find((event) => event.type === "PLAN_READY");
      if (!planEvent) throw new Error("Rencana Momo tidak ditemukan.");
      const plan = JSON.parse(planEvent.message) as { summary: string; steps: Array<{ title: string; agent: string; purpose: string; acceptanceCriteria: string[] }>; questions: string[] };
      if (plan.questions?.length) throw new Error("Rencana masih memiliki pertanyaan klarifikasi. Minta Momo memperbarui rencana sebelum eksekusi.");
      const git = async (cwd: string, args: string[]) => (await execFile("git", ["-C", cwd, ...args], { windowsHide: true, timeout: 15_000, maxBuffer: 2 * 1024 * 1024, encoding: "utf8" })).stdout.trim();
      const topLevel = await git(root, ["rev-parse", "--show-toplevel"]);
      if (await realpath(topLevel) !== root) throw new Error("Path project bukan root repository Git.");
      const changes = await git(root, ["status", "--porcelain", "--untracked-files=all"]);
      if (changes) throw new Error("Repository memiliki perubahan lokal. Simpan atau commit perubahan sebelum menjalankan agen.");
      await git(root, ["rev-parse", "--verify", "HEAD"]);
      await mkdir(configuredWorktreeBase, { recursive: true });
      const worktreeBase = await realpath(configuredWorktreeBase);
      assertWorktreeOutsideRepository(root, worktreeBase);
      const previousImplementation = task.events.find((event) => event.type === "IMPLEMENTATION_READY");
      let designBrief: z.infer<typeof DesignBrief> | null = null;
      if (plan.steps.some((step) => step.agent === "Mochi")) {
        const latestDesignApproval = task.approvals.find((approval) => approval.action === "APPROVE_DESIGN_BRIEF" && approval.createdAt > planEvent.createdAt);
        const existingDesignEvent = task.events.find((event) => event.type === "DESIGN_BRIEF_READY");
        if (latestDesignApproval?.status === "APPROVED" && existingDesignEvent) {
          designBrief = DesignBrief.parse(JSON.parse(existingDesignEvent.message));
        } else {
        if (!(await this.setStage(task.id, "mochi", "DESIGN_BRIEF_STARTED", `Mochi menyusun arahan desain menggunakan model ${model}.`))) return;
        try {
          const designResponse = await fetch(`${baseUrl}/chat/completions`, {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
            signal: AbortSignal.any([cancellation.signal, AbortSignal.timeout(120_000)]),
            body: JSON.stringify({
              model,
              temperature: 0.2,
              response_format: { type: "json_object" },
              messages: [
                { role: "system", content: "Kamu Mochi, Product Designer pada Mad Virtual Intellegent. Buat brief desain implementatif berdasarkan kebutuhan dan rencana. Jangan mengarang kebutuhan. Fokus pada alur pengguna, layar, elemen penting, arah visual, responsivitas, dan aksesibilitas. Balas JSON valid: {summary:string,userFlows:string[],screens:[{name:string,purpose:string,keyElements:string[]}],visualDirection:string,responsiveNotes:string[],accessibilityNotes:string[]}." },
                { role: "user", content: JSON.stringify({ project: task.project.name, brief: task.brief, plan }) },
              ],
            }),
          });
          if (!designResponse.ok) throw new Error(`Mochi menerima HTTP ${designResponse.status}.`);
          const designCompletion = await designResponse.json() as { choices?: Array<{ message?: { content?: string | null } }>; usage?: ProviderUsage };
          await recordAiUsage(this.prisma, this.logger, task.id, "mochi", model, designCompletion.usage);
          const designAnswer = designCompletion.choices?.[0]?.message?.content?.trim();
          if (!designAnswer) throw new Error("Mochi tidak mengembalikan brief desain.");
          designBrief = DesignBrief.parse(JSON.parse(designAnswer.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")));
        } catch (error) {
          if (cancellation.signal.aborted || !(await this.isInProgress(task.id))) return;
          const designError = error instanceof Error ? error.message : "Mochi tidak dapat menyusun brief desain.";
          await this.prisma.taskEvent.create({ data: { taskId: task.id, type: "DESIGN_BRIEF_FAILED", message: designError } });
          this.logger.warn(`Mochi design brief failed for ${task.id}: ${designError}`);
        } finally {
          await this.prisma.agent.updateMany({ where: { id: "mochi" }, data: { status: "AVAILABLE" } });
        }
        if (designBrief) {
          await this.prisma.$transaction(async (transaction) => {
            const changed = await transaction.task.updateMany({ where: { id: task.id, status: "IN_PROGRESS" }, data: { status: "WAITING_APPROVAL", assignedAgentId: null } });
            if (!changed.count) return;
            await transaction.taskEvent.create({ data: { taskId: task.id, type: "DESIGN_BRIEF_READY", message: JSON.stringify(designBrief, null, 2) } });
            await transaction.approval.create({ data: { taskId: task.id, action: "APPROVE_DESIGN_BRIEF", status: "PENDING" } });
          });
          return;
        }
        throw new Error("Mochi gagal membuat brief desain. Tugas dihentikan agar Kiki tidak mulai tanpa persetujuan desain. Kirim ulang tugas setelah provider AI tersedia.");
        }
      }

      const runId = Date.now().toString(36);
      const safeTaskId = task.id.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40);
      branch = `mvi/task-${safeTaskId}-${runId}`;
      worktree = join(worktreeBase, `${safeTaskId}-${runId}`);
      try { await stat(worktree); throw new Error("Workspace task ini sudah ada. Hapus atau tinjau workspace sebelumnya sebelum menjalankan ulang."); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }

      let baseRef = "HEAD";
      if (previousImplementation) {
        const previous = JSON.parse(previousImplementation.message) as { branch?: string; worktreePath?: string };
        const expectedPrefix = `mvi/task-${safeTaskId}-`;
        const previousPath = previous.worktreePath ? resolve(previous.worktreePath) : "";
        const previousRel = previousPath ? relative(worktreeBase, previousPath) : "";
        if (previous.branch?.startsWith(expectedPrefix) && previousPath && previousRel !== ".." && !previousRel.startsWith(`..${sep}`) && !isAbsolute(previousRel)) {
          const previousRoot = previous.worktreePath ? await realpath(previous.worktreePath).catch(() => "") : "";
          if (previousRoot && await git(previousRoot, ["rev-parse", "--show-toplevel"]).then((value) => realpath(value)).then((value) => value === previousRoot).catch(() => false)) baseRef = previous.branch;
        }
      }

      if (!(await this.setStage(task.id, "kiki", "EXECUTION_STARTED", `Kiki mulai bekerja pada branch terisolasi ${branch}.`))) return;
      await git(root, ["worktree", "add", "-b", branch, worktree, baseRef]);
      await this.prisma.taskEvent.create({ data: { taskId: task.id, type: "WORKTREE_CREATED", message: `Branch: ${branch}\nWorktree: ${worktree}` } });
      if (cancellation.signal.aborted || !(await this.isInProgress(task.id))) return;

      const tracked = (await git(worktree, ["ls-files"])).split(/\r?\n/).filter(Boolean);
      const candidates = tracked.filter((path) => !excludedPath.test(path) && allowedExtensions.has(extname(path).toLowerCase()));
      const priority = (path: string) => /(^|\/)(src|app|pages|components|api|lib)(\/|$)/i.test(path) ? 0 : /(^|\/)(readme\.md|index\.)/i.test(path) ? 1 : 2;
      candidates.sort((a, b) => priority(a) - priority(b) || a.localeCompare(b));
      const context: Array<{ path: string; content: string }> = [];
      let contextChars = 0;
      for (const path of candidates) {
        if (context.length >= 35 || contextChars >= 32_000) break;
        const content = await readFile(join(worktree, path), "utf8").catch(() => "");
        if (!content || content.includes("\0")) continue;
        const excerpt = redactSecrets(content).slice(0, Math.min(content.length, 8_000, 32_000 - contextChars));
        context.push({ path, content: excerpt });
        contextChars += excerpt.length;
      }

      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        signal: AbortSignal.any([cancellation.signal, AbortSignal.timeout(180_000)]),
        body: JSON.stringify({
          model,
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: "Kamu Kiki, developer pada Mad Virtual Intellegent. Implementasikan brief hanya pada file yang relevan, patuhi rencana kerja, acceptance criteria, cakupan frontend/backend yang diminta, dan brief desain Mochi bila tersedia. Jangan mengubah lapisan di luar cakupan tanpa alasan teknis yang dinyatakan jelas. Jangan menjalankan command, test, install, deploy, atau mengubah secret/konfigurasi sensitif. Kembalikan hanya JSON valid: {summary:string, files:[{path:string, content:string}]}. Setiap content adalah isi file lengkap, maksimal 12 file. Gunakan hanya file source atau dokumentasi yang relevan. Jangan keluarkan file yang tidak berubah." },
            { role: "user", content: JSON.stringify({ project: task.project.name, brief: task.brief, plan, designBrief, repositoryFiles: context }) },
          ],
        }),
      });
      if (!response.ok) throw new Error(`Model mengembalikan HTTP ${response.status}: ${(await response.text()).slice(0, 400)}`);
      const completion = await response.json() as { choices?: Array<{ message?: { content?: string | null } }>; usage?: ProviderUsage };
      await recordAiUsage(this.prisma, this.logger, task.id, "kiki", model, completion.usage);
      if (cancellation.signal.aborted || !(await this.isInProgress(task.id))) return;
      const answer = completion.choices?.[0]?.message?.content?.trim();
      if (!answer) throw new Error("Model tidak mengembalikan perubahan.");
      const json = answer.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
      const proposed = ProposedChanges.parse(JSON.parse(json));
      const totalBytes = proposed.files.reduce((sum, file) => sum + Buffer.byteLength(file.content), 0);
      if (totalBytes > 250_000) throw new Error("Ukuran total perubahan dari model melebihi batas 250 KB.");
      if (proposed.files.some((file) => containsSecret(file.content))) throw new Error("Model menghasilkan pola yang menyerupai secret. Perubahan diblokir dan tidak ditulis.");

      const touched = new Set<string>();
      for (const file of proposed.files) {
        if (cancellation.signal.aborted || !(await this.isInProgress(task.id))) return;
        const normalized = file.path.replace(/\\/g, "/");
        const target = resolve(worktree, normalized);
        const rel = relative(worktree, target);
        if (!normalized || normalized.startsWith("/") || normalized.split("/").some((part) => part === ".." || part === ".") || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error(`Path file tidak diizinkan: ${file.path}`);
        if (excludedPath.test(normalized) || !allowedExtensions.has(extname(normalized).toLowerCase())) throw new Error(`Tipe atau lokasi file tidak diizinkan: ${file.path}`);
        if (touched.has(normalized)) throw new Error(`Model menghasilkan path ganda: ${file.path}`);
        touched.add(normalized);
        let cursor = worktree;
        for (const segment of normalized.split("/")) {
          cursor = join(cursor, segment);
          try { if ((await lstat(cursor)).isSymbolicLink()) throw new Error(`Path melewati symlink: ${file.path}`); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        }
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, file.content, { encoding: "utf8" });
      }

      for (const path of touched) {
        const isTracked = await git(worktree, ["ls-files", "--error-unmatch", "--", path]).then(() => true).catch(() => false);
        if (!isTracked) await git(worktree, ["add", "--intent-to-add", "--", path]);
        await realpath(join(worktree, path));
      }
      const diffStat = await git(worktree, ["diff", "--stat"]);
      if (!diffStat) throw new Error("Tidak ada perubahan source yang dihasilkan.");
      const fullDiff = await git(worktree, ["diff", "--no-ext-diff"]);
      const diff = fullDiff.length > 100_000 ? `${fullDiff.slice(0, 100_000)}\n\n[Diff dipotong pada batas 100 KB; tinjau workspace lokal untuk sisanya.]` : fullDiff;
      if (!(await this.setStage(task.id, "chiko", "QA_REVIEW_STARTED", "Chiko meninjau diff dan acceptance criteria tanpa menjalankan test.", "kiki"))) return;
      try {
        const qaResponse = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          signal: AbortSignal.any([cancellation.signal, AbortSignal.timeout(120_000)]),
          body: JSON.stringify({
            model,
            temperature: 0.1,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: "Kamu Chiko, QA yang teliti. Lakukan review statis pada diff terhadap brief dan acceptance criteria. Jangan mengaku sudah menjalankan test atau command. Laporkan temuan yang konkret; jika tidak ada, findings boleh kosong. Balas hanya JSON valid: {summary:string, findings:[{severity:'BLOCKER'|'MAJOR'|'MINOR'|'INFO', file:string, issue:string, suggestion:string}]}. Maksimal 20 temuan." },
              { role: "user", content: JSON.stringify({ brief: task.brief, plan, changedFiles: [...touched], diff }) },
            ],
          }),
        });
        if (!qaResponse.ok) throw new Error(`Chiko menerima HTTP ${qaResponse.status}.`);
        const qaCompletion = await qaResponse.json() as { choices?: Array<{ message?: { content?: string | null } }>; usage?: ProviderUsage };
        await recordAiUsage(this.prisma, this.logger, task.id, "chiko", model, qaCompletion.usage);
        const qaAnswer = qaCompletion.choices?.[0]?.message?.content?.trim();
        if (!qaAnswer) throw new Error("Chiko tidak mengembalikan hasil review.");
        const qaJson = qaAnswer.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
        const qaReview = QAReview.parse(JSON.parse(qaJson));
        if (cancellation.signal.aborted || !(await this.isInProgress(task.id))) return;
        await this.prisma.taskEvent.create({ data: { taskId: task.id, type: "QA_REVIEW_READY", message: JSON.stringify(qaReview) } });
      } catch (error) {
        if (cancellation.signal.aborted || !(await this.isInProgress(task.id))) return;
        const qaError = error instanceof Error ? error.message : "Review Chiko tidak dapat diselesaikan.";
        await this.prisma.taskEvent.create({ data: { taskId: task.id, type: "QA_REVIEW_FAILED", message: qaError } });
      } finally {
        await this.prisma.agent.updateMany({ where: { id: "chiko" }, data: { status: "AVAILABLE" } });
      }
      if (plan.steps.some((step) => step.agent === "Neko")) {
        if (!(await this.setStage(task.id, "neko", "DEVOPS_REVIEW_STARTED", "Neko meninjau kesiapan operasional secara statis; tidak menjalankan deployment atau command.", "chiko"))) return;
        try {
          const opsResponse = await fetch(`${baseUrl}/chat/completions`, {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
            signal: AbortSignal.any([cancellation.signal, AbortSignal.timeout(120_000)]),
            body: JSON.stringify({
              model,
              temperature: 0.1,
              response_format: { type: "json_object" },
              messages: [
                { role: "system", content: "Kamu Neko, DevOps yang praktis dan dapat diandalkan. Tinjau kesiapan operasional dari brief, acceptance criteria, diff, dan konfigurasi repository yang diberikan. Periksa kebutuhan environment, health checks, migrasi, CI/CD, logging/monitoring, keamanan konfigurasi, dan rollback bila relevan. Jangan menganggap sesuatu sudah ada jika tidak terlihat dalam konteks. Jangan menjalankan atau mengklaim deploy, command, maupun test. Berikan rekomendasi saja. Balas JSON: {summary:string,readiness:'READY'|'NEEDS_ATTENTION',checklist:[{area:string,status:'READY'|'NEEDS_WORK'|'NOT_APPLICABLE',detail:string,recommendation:string}]}. Maksimal 15 item." },
                { role: "user", content: JSON.stringify({ project: task.project.name, brief: task.brief, plan, changedFiles: [...touched], diff, repositoryFiles: context.filter((file) => /(^|\/)(package\.json|dockerfile|docker-compose[^/]*\.ya?ml|\.env\.example|\.github\/workflows\/[^/]+|.*migration.*)$/i.test(file.path)).slice(0, 12) }) },
              ],
            }),
          });
          if (!opsResponse.ok) throw new Error(`Neko menerima HTTP ${opsResponse.status}.`);
          const opsCompletion = await opsResponse.json() as { choices?: Array<{ message?: { content?: string | null } }>; usage?: ProviderUsage };
          await recordAiUsage(this.prisma, this.logger, task.id, "neko", model, opsCompletion.usage);
          const opsAnswer = opsCompletion.choices?.[0]?.message?.content?.trim();
          if (!opsAnswer) throw new Error("Neko tidak mengembalikan hasil review operasional.");
          const opsJson = opsAnswer.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
          const opsReview = DevOpsReview.parse(JSON.parse(opsJson));
          if (cancellation.signal.aborted || !(await this.isInProgress(task.id))) return;
          await this.prisma.taskEvent.create({ data: { taskId: task.id, type: "DEVOPS_REVIEW_READY", message: JSON.stringify(opsReview) } });
        } catch (error) {
          if (cancellation.signal.aborted || !(await this.isInProgress(task.id))) return;
          const opsError = error instanceof Error ? error.message : "Review Neko tidak dapat diselesaikan.";
          await this.prisma.taskEvent.create({ data: { taskId: task.id, type: "DEVOPS_REVIEW_FAILED", message: opsError } });
          this.logger.warn(`Neko review failed for ${task.id}: ${opsError}`);
        } finally {
          await this.prisma.agent.updateMany({ where: { id: "neko" }, data: { status: "AVAILABLE" } });
        }
      }
      const reviewMessage = JSON.stringify({ summary: proposed.summary, branch, worktreePath: worktree, files: [...touched], diffStat, diff, automaticTestsRun: false });
      await this.prisma.$transaction(async (transaction) => {
        const changed = await transaction.task.updateMany({ where: { id: task.id, status: "IN_PROGRESS" }, data: { status: "REVIEW", assignedAgentId: null } });
        if (!changed.count) return;
        await transaction.taskEvent.create({ data: { taskId: task.id, type: "IMPLEMENTATION_READY", message: reviewMessage } });
        await transaction.approval.create({ data: { taskId: task.id, action: "REVIEW_IMPLEMENTATION", status: "PENDING" } });
        await transaction.deliverable.create({ data: { taskId: task.id, name: branch, kind: "GIT_WORKTREE", uri: worktree } });
        await transaction.agent.updateMany({ where: { id: "kiki" }, data: { status: "AVAILABLE" } });
      });
    } catch (error) {
      const current = await this.prisma.task.findUnique({ where: { id: task.id }, select: { status: true } });
      if (cancellation.signal.aborted || current?.status !== "IN_PROGRESS") return;
      const message = error instanceof Error ? error.message : "Kesalahan tidak diketahui saat mengeksekusi tugas.";
      await this.prisma.$transaction(async (transaction) => {
        const changed = await transaction.task.updateMany({ where: { id: task.id, status: "IN_PROGRESS" }, data: { status: "BLOCKED", assignedAgentId: null } });
        if (!changed.count) return;
        await transaction.taskEvent.create({ data: { taskId: task.id, type: "TASK_BLOCKED", message: `Eksekusi Kiki gagal/terhenti: ${message}${worktree ? ` Workspace: ${worktree}` : ""}` } });
        await transaction.agent.updateMany({ where: { id: task.assignedAgentId ?? "kiki" }, data: { status: "AVAILABLE" } });
      });
      this.logger.error(`Task execution failed for ${task.id}: ${message}`);
      throw error;
    } finally {
      this.cancellations.finish(task.id, cancellation);
    }
  }

  private async isInProgress(taskId: string) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId }, select: { status: true } });
    return task?.status === "IN_PROGRESS";
  }

  private async setStage(taskId: string, agentId: string, type: string, message: string, releaseAgentId?: string) {
    return this.prisma.$transaction(async (transaction) => {
      const changed = await transaction.task.updateMany({ where: { id: taskId, status: "IN_PROGRESS" }, data: { assignedAgentId: agentId } });
      if (!changed.count) return false;
      await transaction.taskEvent.create({ data: { taskId, type, message } });
      if (releaseAgentId) await transaction.agent.updateMany({ where: { id: releaseAgentId }, data: { status: "AVAILABLE" } });
      await transaction.agent.updateMany({ where: { id: agentId }, data: { status: "WORKING" } });
      return true;
    });
  }
}
