import { run } from "@openai/agents";
import { Capabilities, Manifest, SandboxAgent, mount, localBindMountStrategy } from "@openai/agents/sandbox";
import { DockerSandboxClient } from "@openai/agents/sandbox/local";
import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Injectable, Logger } from "@nestjs/common";
import { Job } from "bullmq";
import { existsSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service.js";

const ImplementationReport = z.object({
  summary: z.string(),
  changedFiles: z.array(z.string()).max(30),
  verification: z.array(z.string()).max(10),
  followUps: z.array(z.string()).max(10),
});

@Injectable()
@Processor("agent-implementations", { concurrency: 1 })
export class TaskExecutorProcessor extends WorkerHost {
  private readonly logger = new Logger(TaskExecutorProcessor.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async process(job: Job<{ taskId: string }>) {
    if (job.name !== "execute-task") return;

    const task = await this.prisma.task.findUnique({
      where: { id: job.data.taskId },
      include: { project: true, events: { where: { type: { in: ["PLAN_READY", "IMPLEMENTATION_REVISION_REQUESTED"] } }, orderBy: { createdAt: "desc" }, take: 10 } },
    });
    if (!task || task.status !== "IN_PROGRESS" || !task.worktreePath || !task.worktreeBranch) return;

    try {
      if (!process.env.OPENAI_API_KEY?.trim()) throw new Error("OPENAI_API_KEY tidak tersedia pada worker.");
      if (!existsSync(task.worktreePath)) throw new Error("Folder worktree tidak ditemukan.");

      const repositoryRoot = realpathSync(task.project.repositoryPath ?? "");
      const worktreePath = realpathSync(task.worktreePath);
      const expectedWorktree = join(repositoryRoot, ".mad-agent", "worktrees", task.id);
      const worktreeRelative = relative(expectedWorktree, worktreePath);
      if (worktreePath !== expectedWorktree || worktreeRelative !== "" || isAbsolute(worktreeRelative) || worktreeRelative.startsWith(`..${sep}`)) {
        throw new Error("Path worktree tidak cocok dengan lokasi yang diharapkan; eksekusi dihentikan.");
      }

      const plan = task.events.find((event) => event.type === "PLAN_READY")?.message ?? "Belum ada rencana tersimpan.";
      const revisionNotes = task.events.filter((event) => event.type === "IMPLEMENTATION_REVISION_REQUESTED").map((event) => event.message);
      await this.prisma.taskEvent.create({
        data: { taskId: task.id, type: "IMPLEMENTATION_STARTED", message: `Kiki mulai bekerja di ${task.worktreeBranch} menggunakan sandbox Docker tanpa akses jaringan.` },
      });

      const manifest = new Manifest({
        root: "/workspace",
        entries: {
          repo: mount({
            source: worktreePath,
            mountPath: "/workspace/repo",
            readOnly: false,
            mountStrategy: localBindMountStrategy(),
          }),
        },
      });
      const coder = new SandboxAgent({
        name: "Kiki — Developer",
        model: process.env.OPENAI_MODEL ?? "gpt-4.1",
        instructions: [
          "You are Kiki, a careful software developer working for Mad Virtual Intellegent.",
          "Inspect the repository and its instructions before editing. Work only inside /workspace/repo.",
          "Implement the user's brief and the approved work plan. Preserve existing patterns and avoid unrelated changes.",
          "When review notes conflict, follow the newest note first.",
          "Do not commit, push, access credentials, or attempt network access. The Docker sandbox has networking disabled.",
          "Do not run test suites or alter tests unless the task explicitly requests testing. In your final response, return strict JSON with summary, changedFiles, verification, and followUps.",
          "If requirements are unclear or the repository cannot be changed safely, stop and explain this in followUps without inventing requirements.",
        ].join(" "),
        defaultManifest: manifest,
        capabilities: Capabilities.default(),
        outputType: ImplementationReport,
      });
      const result = await run(coder, `Project: ${task.project.name}\nTask brief:\n${task.brief}\n\nApproved work plan:\n${plan}\n${revisionNotes.length ? `\nUser review notes from newest to oldest:\n${revisionNotes.map((note, index) => `${index + 1}. ${note}`).join("\n")}` : ""}\n\nImplement this task in the repository mounted at /workspace/repo. Apply the review notes to the existing changes. Do not commit or push. Do not run tests. Return the requested JSON report.`, {
        maxTurns: 30,
        sandbox: { client: new DockerSandboxClient({ image: process.env.AGENT_SANDBOX_IMAGE ?? "node:22-bookworm-slim", networkMode: "none" }) },
      });
      if (!result.finalOutput) throw new Error("Kiki tidak menghasilkan laporan implementasi.");
      const report = result.finalOutput;
      const message = JSON.stringify(report);

      await this.prisma.$transaction([
        this.prisma.task.update({ where: { id: task.id }, data: { status: "REVIEW" } }),
        this.prisma.agent.updateMany({ where: { id: "kiki" }, data: { status: "REVIEWING" } }),
        this.prisma.taskEvent.create({ data: { taskId: task.id, type: "IMPLEMENTATION_READY", message } }),
        this.prisma.deliverable.create({
          data: { taskId: task.id, name: "Implementasi Kiki", kind: "GIT_BRANCH", uri: task.worktreeBranch },
        }),
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Kesalahan tidak diketahui pada coding agent.";
      this.logger.error(`Task implementation failed for ${task.id}: ${message}`);
      await this.prisma.$transaction([
        this.prisma.task.update({ where: { id: task.id }, data: { status: "BLOCKED" } }),
        this.prisma.agent.updateMany({ where: { id: "kiki" }, data: { status: "AVAILABLE" } }),
        this.prisma.taskEvent.create({ data: { taskId: task.id, type: "IMPLEMENTATION_FAILED", message: message.slice(0, 1500) } }),
      ]);
      throw error;
    }
  }
}
