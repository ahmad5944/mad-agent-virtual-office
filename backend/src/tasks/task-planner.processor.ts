import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Injectable, Logger } from "@nestjs/common";
import { Job } from "bullmq";
import { z } from "zod";
import { getAiProviderConfig } from "../config/ai-config.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { TaskCancellationRegistry } from "./task-cancellation.registry.js";
import { WorkerStartupGate } from "./worker-startup.gate.js";
import { recordAiUsage } from "./ai-usage.js";
import type { ProviderUsage } from "./ai-usage.js";

const WorkPlan = z.object({
  summary: z.string(),
  steps: z.array(z.object({
    title: z.string(),
    agent: z.enum(["Momo", "Mimi", "Piko", "Kiki", "Mochi", "Chiko", "Neko"]),
    purpose: z.string(),
    acceptanceCriteria: z.array(z.string()),
  })).max(8),
  questions: z.array(z.string()).max(8),
});
const BAAnalysis = z.object({
  summary: z.string(),
  requirements: z.array(z.string()).max(12),
  assumptions: z.array(z.string()).max(8),
  questions: z.array(z.string()).max(8),
});
const TechnicalReview = z.object({
  summary: z.string().min(1).max(4000),
  readiness: z.enum(["READY", "NEEDS_CLARIFICATION", "RISK_REVIEW"]),
  findings: z.array(z.object({
    severity: z.enum(["BLOCKER", "MAJOR", "MINOR", "INFO"]),
    topic: z.string().min(1).max(240),
    detail: z.string().min(1).max(1500),
    recommendation: z.string().max(1500),
  })).max(12),
});

async function requestJsonModel(baseUrl: string, apiKey: string, model: string, system: string, user: string, onUsage: (usage?: ProviderUsage | null) => Promise<void>, signal?: AbortSignal) {
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(90_000)]) : AbortSignal.timeout(90_000),
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    }),
  });
  if (!response.ok) {
    const details = (await response.text()).slice(0, 500);
    throw new Error(`9Router/API mengembalikan HTTP ${response.status}${details ? `: ${details}` : ""}`);
  }
  const completion = await response.json() as { choices?: Array<{ message?: { content?: string | null } }>; usage?: ProviderUsage };
  await onUsage(completion.usage);
  const content = completion.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error("Model tidak mengembalikan isi jawaban.");
  const json = content.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(json) as unknown;
}

@Injectable()
@Processor("agent-runs", { concurrency: 2 })
export class TaskPlannerProcessor extends WorkerHost {
  private readonly logger = new Logger(TaskPlannerProcessor.name);

  constructor(private readonly prisma: PrismaService, private readonly cancellations: TaskCancellationRegistry, private readonly gate: WorkerStartupGate) {
    super();
  }

  async process(job: Job<{ taskId: string }>) {
    await this.gate.waitUntilReady();
    if (job.name !== "plan-task") return;
    const task = await this.prisma.task.findUnique({
      where: { id: job.data.taskId },
      include: { project: true },
    });
    if (!task || task.status !== "QUEUED") return;

    const { baseUrl, model, apiKey } = getAiProviderConfig();
    const claimed = await this.startAnalysis(task.id, `Mimi mulai mengurai kebutuhan dengan model ${model}.`);
    if (!claimed) return;

    if (!apiKey) {
      await this.blockTask(task.id, "OPENAI_API_KEY belum diatur. Tambahkan key provider AI di backend/.env, lalu kirim ulang tugas.");
      return;
    }

    const cancellation = this.cancellations.begin(task.id);
    if (!cancellation) return;
    try {
      if (!(await this.isPlanning(task.id))) return;
      const analysis = BAAnalysis.parse(await requestJsonModel(
        baseUrl,
        apiKey,
        model,
        [
          "Kamu Mimi, BA/SA untuk Mad Virtual Intellegent.",
          "Analisis brief menjadi ringkasan, kebutuhan eksplisit, asumsi yang perlu dikonfirmasi, dan pertanyaan klarifikasi.",
          "Jangan menambah kebutuhan bisnis yang tidak disebutkan. Pisahkan fakta dari asumsi.",
          "Balas JSON valid: {summary:string, requirements:string[], assumptions:string[], questions:string[]}. Maksimal 12 requirement, 8 asumsi, dan 8 pertanyaan.",
        ].join(" "),
        `Project: ${task.project.name}\nBrief pengguna:\n${task.brief}`,
        (usage) => recordAiUsage(this.prisma, this.logger, task.id, "mimi", model, usage),
        cancellation.signal,
      ));
      if (cancellation.signal.aborted || !(await this.startPlanning(task.id, analysis, `Momo menyusun rencana dari analisis Mimi dengan model ${model}.`))) return;
      const plan = WorkPlan.parse(await requestJsonModel(
        baseUrl,
        apiKey,
        model,
        [
          "Kamu adalah Momo, PM untuk Mad Virtual Intellegent.",
          "Ubah brief pengguna dan analisis Mimi menjadi rencana kerja yang ringkas, terurut, dan dapat diperiksa.",
          "Patuhi cakupan yang diminta (frontend saja, backend saja, atau full-stack). Jangan merencanakan perubahan di luar cakupan kecuali dependensi teknis membuatnya wajib; jika demikian, jelaskan alasannya dan minta persetujuan.",
          "Jika pekerjaan menyentuh deployment, infrastruktur, pipeline CI/CD, atau konfigurasi runtime, masukkan Neko untuk membuat checklist kesiapan operasional. Neko hanya memberi review statis; jangan merencanakan deployment otomatis.",
          "Jangan mengaku sudah mengerjakan kode atau mengubah file. Ini hanya perencanaan.",
          "Pertahankan pertanyaan penting Mimi pada daftar questions. Jangan mengarang asumsi bisnis.",
          "Setiap langkah harus memiliki acceptance criteria yang dapat diverifikasi.",
          "Balas hanya sebagai JSON valid: {summary:string, steps:[{title:string, agent:string, purpose:string, acceptanceCriteria:string[]}], questions:string[]}.",
          "Nilai agent salah satu: Momo, Mimi, Piko, Kiki, Mochi, Chiko, Neko. Maksimal 8 langkah dan 8 pertanyaan.",
        ].join(" "),
        JSON.stringify({ project: task.project.name, brief: task.brief, baAnalysis: analysis }),
        (usage) => recordAiUsage(this.prisma, this.logger, task.id, "momo", model, usage),
        cancellation.signal,
      ));
      if (cancellation.signal.aborted || !(await this.startTechnicalReview(task.id, `Piko meninjau kelayakan teknis rencana Momo dengan model ${model}.`))) return;
      let technicalReview: z.infer<typeof TechnicalReview> | null = null;
      try {
        technicalReview = TechnicalReview.parse(await requestJsonModel(
          baseUrl,
          apiKey,
          model,
          [
            "Kamu Piko, Senior Developer dan mentor teknis.",
            "Review kelayakan teknis rencana Momo terhadap brief dan analisis Mimi. Cari dependensi yang terlewat, urutan kerja yang berisiko, scope yang belum jelas, dan acceptance criteria yang tak dapat diverifikasi.",
            "Jangan mengubah rencana, menulis kode, atau mengaku menjalankan test. Berikan rekomendasi yang dapat ditindaklanjuti.",
            "Balas JSON valid: {summary:string, readiness:'READY'|'NEEDS_CLARIFICATION'|'RISK_REVIEW', findings:[{severity:'BLOCKER'|'MAJOR'|'MINOR'|'INFO', topic:string, detail:string, recommendation:string}]}. Maksimal 12 temuan.",
          ].join(" "),
          JSON.stringify({ project: task.project.name, brief: task.brief, baAnalysis: analysis, workPlan: plan }),
          (usage) => recordAiUsage(this.prisma, this.logger, task.id, "piko", model, usage),
          cancellation.signal,
        ));
      } catch (error) {
        if (cancellation.signal.aborted || !(await this.isPlanning(task.id))) return;
        const reviewError = error instanceof Error ? error.message : "Review teknis Piko tidak dapat diselesaikan.";
        await this.prisma.taskEvent.create({ data: { taskId: task.id, type: "PIKO_REVIEW_FAILED", message: reviewError } });
        this.logger.warn(`Piko review failed for ${task.id}: ${reviewError}`);
      }
      await this.savePlan(task.id, plan, technicalReview);
    } catch (error) {
      if (cancellation.signal.aborted || !(await this.isPlanning(task.id))) return;
      const message = error instanceof Error ? error.message : "Kesalahan tidak diketahui saat menyusun rencana.";
      const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      if (finalAttempt) await this.blockTask(task.id, `Analisis Mimi atau rencana Momo gagal: ${message}`);
      this.logger.error(`Task planning failed for ${task.id}: ${message}`);
      throw error;
    } finally {
      this.cancellations.finish(task.id, cancellation);
    }
  }

  private async isPlanning(taskId: string) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId }, select: { status: true } });
    return task?.status === "PLANNING";
  }

  private async startAnalysis(taskId: string, message: string) {
    return this.prisma.$transaction(async (transaction) => {
      const claimed = await transaction.task.updateMany({
        where: { id: taskId, status: "QUEUED" },
        data: { status: "PLANNING", assignedAgentId: "mimi" },
      });
      if (!claimed.count) return false;
      await transaction.taskEvent.create({ data: { taskId, type: "BA_ANALYSIS_STARTED", message } });
      await transaction.agent.updateMany({ where: { id: "mimi" }, data: { status: "WORKING" } });
      return true;
    });
  }

  private async startPlanning(taskId: string, analysis: z.infer<typeof BAAnalysis>, message: string) {
    return this.prisma.$transaction(async (transaction) => {
      const changed = await transaction.task.updateMany({ where: { id: taskId, status: "PLANNING" }, data: { assignedAgentId: "momo" } });
      if (!changed.count) return false;
      await transaction.taskEvent.createMany({ data: [
        { taskId, type: "BA_ANALYSIS_READY", message: JSON.stringify(analysis, null, 2) },
        { taskId, type: "PLANNING_STARTED", message },
      ] });
      await transaction.agent.updateMany({ where: { id: "mimi" }, data: { status: "AVAILABLE" } });
      await transaction.agent.updateMany({ where: { id: "momo" }, data: { status: "WORKING" } });
      return true;
    });
  }

  private async savePlan(taskId: string, plan: z.infer<typeof WorkPlan>, technicalReview: z.infer<typeof TechnicalReview> | null) {
    await this.prisma.$transaction(async (transaction) => {
      const changed = await transaction.task.updateMany({ where: { id: taskId, status: "PLANNING" }, data: { status: "WAITING_APPROVAL", assignedAgentId: null } });
      if (!changed.count) return;
      if (technicalReview) await transaction.taskEvent.create({ data: { taskId, type: "PIKO_REVIEW_READY", message: JSON.stringify(technicalReview, null, 2) } });
      await transaction.taskEvent.create({ data: { taskId, type: "PLAN_READY", message: JSON.stringify(plan, null, 2) } });
      await transaction.approval.create({ data: { taskId, action: "APPROVE_WORK_PLAN", status: "PENDING" } });
      await transaction.agent.updateMany({ where: { id: "momo" }, data: { status: "AVAILABLE" } });
      await transaction.agent.updateMany({ where: { id: "mimi" }, data: { status: "AVAILABLE" } });
      await transaction.agent.updateMany({ where: { id: "piko" }, data: { status: "AVAILABLE" } });
    });
  }

  private async startTechnicalReview(taskId: string, message: string) {
    return this.prisma.$transaction(async (transaction) => {
      const changed = await transaction.task.updateMany({ where: { id: taskId, status: "PLANNING" }, data: { assignedAgentId: "piko" } });
      if (!changed.count) return false;
      await transaction.taskEvent.create({ data: { taskId, type: "PIKO_REVIEW_STARTED", message } });
      await transaction.agent.updateMany({ where: { id: "momo" }, data: { status: "AVAILABLE" } });
      await transaction.agent.updateMany({ where: { id: "piko" }, data: { status: "WORKING" } });
      return true;
    });
  }

  private async blockTask(taskId: string, message: string) {
    await this.prisma.$transaction(async (transaction) => {
      const changed = await transaction.task.updateMany({ where: { id: taskId, status: "PLANNING" }, data: { status: "BLOCKED", assignedAgentId: null } });
      if (!changed.count) return;
      await transaction.taskEvent.create({ data: { taskId, type: "TASK_BLOCKED", message } });
      await transaction.agent.updateMany({ where: { id: "momo" }, data: { status: "AVAILABLE" } });
      await transaction.agent.updateMany({ where: { id: "mimi" }, data: { status: "AVAILABLE" } });
      await transaction.agent.updateMany({ where: { id: "piko" }, data: { status: "AVAILABLE" } });
    });
  }
}
