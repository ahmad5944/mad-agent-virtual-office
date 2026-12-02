import { Agent, run } from "@openai/agents";
import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Injectable, Logger } from "@nestjs/common";
import { Job } from "bullmq";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service.js";

const WorkPlan = z.object({
  demo: z.boolean().optional(),
  summary: z.string(),
  steps: z.array(z.object({
    title: z.string(),
    agent: z.enum(["Momo", "Mimi", "Piko", "Kiki", "Mochi", "Chiko", "Neko"]),
    purpose: z.string(),
    acceptanceCriteria: z.array(z.string()),
  })).max(8),
  questions: z.array(z.string()).max(3),
});

@Injectable()
@Processor("agent-runs", { concurrency: 2 })
export class TaskPlannerProcessor extends WorkerHost {
  private readonly logger = new Logger(TaskPlannerProcessor.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async process(job: Job<{ taskId: string }>) {
    if (job.name !== "plan-task") return;
    const task = await this.prisma.task.findUnique({
      where: { id: job.data.taskId },
      include: { project: true },
    });
    if (!task || ["WAITING_APPROVAL", "REVIEW", "COMPLETED", "CANCELLED"].includes(task.status)) return;

    const aiMode = (process.env.AI_MODE ?? "demo").toLowerCase();
    if (aiMode === "demo") {
      await this.startPlanning(task.id, "Momo menyusun rencana contoh dalam mode demo.");
      await this.savePlan(task.id, {
        demo: true,
        summary: `Rencana contoh untuk pekerjaan di project ${task.project.name}. Rencana ini dibuat lokal tanpa memanggil model AI.`,
        steps: [
          { title: "Perjelas kebutuhan dan kriteria penerimaan", agent: "Mimi", purpose: "Menguraikan brief menjadi kebutuhan yang dapat diperiksa.", acceptanceCriteria: ["Kebutuhan utama tertulis", "Kriteria selesai dapat diverifikasi"] },
          { title: "Tinjau pendekatan teknis", agent: "Piko", purpose: "Menentukan desain teknis sebelum implementasi.", acceptanceCriteria: ["Dampak ke sistem lama diidentifikasi", "Pendekatan implementasi diringkas"] },
          { title: "Siapkan implementasi", agent: "Kiki", purpose: "Mengerjakan perubahan setelah rencana dan ruang lingkup disetujui.", acceptanceCriteria: ["Perubahan sesuai acceptance criteria", "Tidak mengubah area di luar brief"] },
          { title: "Periksa hasil", agent: "Chiko", purpose: "Mengecek hasil dan kasus tepi sebelum ditandai selesai.", acceptanceCriteria: ["Skenario utama diperiksa", "Temuan dicatat untuk ditinjau"] },
        ],
        questions: ["Stack teknologi dan repository target belum dipilih.", "Perilaku atau tampilan apa yang menjadi kriteria selesai untuk brief ini?"],
      });
      return;
    }

    if (aiMode !== "openai") {
      await this.blockTask(task.id, `AI_MODE '${aiMode}' tidak didukung. Gunakan 'demo' atau 'openai'.`);
      return;
    }

    if (!process.env.OPENAI_API_KEY?.trim()) {
      await this.blockTask(task.id, "OPENAI_API_KEY belum diatur. Tambahkan key di backend/.env, lalu kirim ulang tugas.");
      return;
    }

    await this.startPlanning(task.id, "Momo mulai menyusun rencana kerja dengan OpenAI API.");

    try {
      const planner = new Agent({
        name: "Momo — Project Manager",
        instructions: [
          "Kamu adalah Momo, PM untuk Mad Virtual Intellegent.",
          "Ubah brief pengguna menjadi rencana kerja yang ringkas, terurut, dan dapat diperiksa.",
          "Tugaskan setiap langkah ke satu peran yang sesuai dari tim: Momo, Mimi, Piko, Kiki, Mochi, Chiko, Neko.",
          "Jangan mengaku sudah mengerjakan kode atau mengubah file. Ini hanya perencanaan.",
          "Jika detail penting belum ada, masukkan pertanyaan klarifikasi. Jangan mengarang asumsi bisnis.",
          "Tulis kriteria penerimaan yang dapat diverifikasi untuk setiap langkah.",
        ].join(" "),
        outputType: WorkPlan,
      });

      const result = await run(planner, `Project: ${task.project.name}\nBrief pengguna:\n${task.brief}`);
      if (!result.finalOutput) throw new Error("Momo tidak menghasilkan rencana kerja.");
      await this.savePlan(task.id, result.finalOutput);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Kesalahan tidak diketahui saat menyusun rencana.";
      const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      if (finalAttempt) await this.blockTask(task.id, `Momo gagal menyusun rencana: ${message}`);
      this.logger.error(`Task planning failed for ${task.id}: ${message}`);
      throw error;
    }
  }

  private async startPlanning(taskId: string, message: string) {
    await this.prisma.$transaction([
      this.prisma.task.update({ where: { id: taskId }, data: { status: "PLANNING" } }),
      this.prisma.taskEvent.create({ data: { taskId, type: "PLANNING_STARTED", message } }),
      this.prisma.agent.updateMany({ where: { id: "momo" }, data: { status: "WORKING" } }),
    ]);
  }

  private async savePlan(taskId: string, plan: z.infer<typeof WorkPlan>) {
    await this.prisma.$transaction([
      this.prisma.task.update({ where: { id: taskId }, data: { status: "WAITING_APPROVAL" } }),
      this.prisma.taskEvent.create({ data: { taskId, type: "PLAN_READY", message: JSON.stringify(plan, null, 2) } }),
      this.prisma.approval.create({ data: { taskId, action: "APPROVE_WORK_PLAN", status: "PENDING" } }),
      this.prisma.agent.updateMany({ where: { id: "momo" }, data: { status: "AVAILABLE" } }),
    ]);
  }

  private async blockTask(taskId: string, message: string) {
    await this.prisma.$transaction([
      this.prisma.task.update({ where: { id: taskId }, data: { status: "BLOCKED" } }),
      this.prisma.taskEvent.create({ data: { taskId, type: "TASK_BLOCKED", message } }),
      this.prisma.agent.updateMany({ where: { id: "momo" }, data: { status: "AVAILABLE" } }),
    ]);
  }
}
