"use client";

import { type CSSProperties, type FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";

type Agent = { name: string; role: string; cat: string; color: string; activity: string; status: string; backendStatus?: string; currentProject?: string; approvalAction?: string | null; selected?: boolean };
type OfficeAgentPosition = { left: number; top: number; room: string };
type OfficeWalker = OfficeAgentPosition & { id: string; name: string; cat: string; color: string; hallStartX: number; hallStartY: number; hallEndX: number; hallEndY: number; endX: number; endY: number };
type AgentRecord = { id: string; name: string; role: string; status: string; approvalAction?: string | null; currentTask: { id: string; title: string; status: string; project: { name: string } } | null };
type TaskEvent = { type: string; message: string; createdAt?: string };
type ApprovalRecord = { id: string; status: string; action: string };
type ImplementationReview = { summary: string; branch: string; worktreePath: string; files: string[]; diffStat: string; diff: string; automaticTestsRun: boolean };
type TaskRecord = { id: string; title: string; brief: string; status: string; createdAt: string; updatedAt?: string; project?: { id: string; name: string }; events?: TaskEvent[]; approvals?: ApprovalRecord[] };
type ProjectRecord = { id: string; name: string; description?: string; status: string; repositoryPath?: string | null; _count: { tasks: number } };
type RepositoryStatus = { configured: boolean; available?: boolean; repositoryPath?: string; branch?: string; hasCommit?: boolean; workingTreeClean?: boolean; changedFileCount?: number; untrackedFileCount?: number; remoteUrl?: string | null; remoteMatches?: boolean; readyForWorktree: boolean; blockers: string[]; warnings: string[] };
type DeliverableRecord = { id: string; name: string; kind: string; uri?: string | null; createdAt: string; task: { id: string; title: string; status: string; project: { id: string; name: string } } };
type WorkPlan = { summary: string; steps: { title: string; agent: string; purpose: string; acceptanceCriteria: string[] }[]; questions: string[] };
type QAReviewRecord = { summary: string; findings: { severity: "BLOCKER" | "MAJOR" | "MINOR" | "INFO"; file: string; issue: string; suggestion: string }[] };
type DevOpsReviewRecord = { summary: string; readiness: "READY" | "NEEDS_ATTENTION"; checklist: { area: string; status: "READY" | "NEEDS_WORK" | "NOT_APPLICABLE"; detail: string; recommendation: string }[] };
type BAAnalysisRecord = { summary: string; requirements: string[]; assumptions: string[]; questions: string[] };
type TechnicalReviewRecord = { summary: string; readiness: "READY" | "NEEDS_CLARIFICATION" | "RISK_REVIEW"; findings: { severity: "BLOCKER" | "MAJOR" | "MINOR" | "INFO"; topic: string; detail: string; recommendation: string }[] };
type DesignBriefRecord = { summary: string; userFlows: string[]; screens: { name: string; purpose: string; keyElements: string[] }[]; visualDirection: string; responsiveNotes: string[]; accessibilityNotes: string[] };
type AgentUsageSummary = { agentId: string; calls: number; reportedCalls: number; promptTokens: number; completionTokens: number; totalTokens: number; models: string[] };
type UsageTotals = { calls: number; reportedCalls: number; promptTokens: number; completionTokens: number; totalTokens: number };
type ReportSummary = { total: number; byStatus: Record<string, number>; projects: { id: string; name: string; status: string; total: number; byStatus: Record<string, number>; aiUsage?: UsageTotals }[]; aiUsage?: UsageTotals & { byAgent: AgentUsageSummary[] }; generatedAt: string };
type TaskSearchResponse = { data: TaskRecord[]; total: number; page: number; pageSize: number; pageCount: number };
type ActionableTasksResponse = { data: TaskRecord[]; total: number };
type DeliverablesResponse = { data: DeliverableRecord[]; total: number; page: number; pageSize: number; pageCount: number };
type AISettingsRecord = { providerConfigured: boolean; planning: { model: string; baseUrl: string }; implementation: { model: string; baseUrl: string }; keyName: string; localOnly: boolean };
type HealthRecord = { status: "ok" | "degraded"; dependencies: { database: "ok" | "unavailable"; redis: "ok" | "unavailable" }; checkedAt: string };
type ProviderCheckResult = { checkedAt: string; planning: { status: "ok" | "error" | "unreachable" | "not_configured"; model?: string; httpStatus?: number }; implementation: { status: "ok" | "error" | "unreachable" | "not_configured"; model?: string; httpStatus?: number } };
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
function reportQuerySuffix(projectId: string, from: string, to: string) {
  const query = new URLSearchParams();
  if (projectId) query.set("projectId", projectId);
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  const serialized = query.toString();
  return serialized ? `?${serialized}` : "";
}
const ACTIVE_PROJECT_STORAGE_KEY = "mvi.active-project";
const ALL_PROJECTS_SELECTION = "__all__";
const REDUCE_MOTION_STORAGE_KEY = "mvi.reduce-motion";

const agents: Agent[] = [
  { name: "Momo", role: "PM · Leader", cat: "🐈", color: "sand", activity: "Menyusun prioritas sprint", status: "Planning" },
  { name: "Mimi", role: "BA / SA", cat: "🐈‍⬛", color: "peach", activity: "Merinci acceptance criteria", status: "Working" },
  { name: "Piko", role: "Senior Developer", cat: "🐱", color: "blue", activity: "Review rancangan API", status: "Reviewing" },
  { name: "Kiki", role: "Developer", cat: "🐈‍⬛", color: "ink", activity: "Membangun modul autentikasi", status: "Working" },
  { name: "Mochi", role: "Designer", cat: "🐈", color: "pink", activity: "Membuat konsep halaman login", status: "Designing" },
  { name: "Chiko", role: "QA", cat: "🐈", color: "orange", activity: "Menyiapkan skenario pengujian", status: "Testing" },
  { name: "Neko", role: "DevOps", cat: "🐈‍⬛", color: "gray", activity: "Memeriksa pipeline CI", status: "Monitoring" },
];

const nav = [
  ["⌂", "Dashboard"], ["▦", "Virtual Office"], ["▣", "Projects"], ["☷", "Tasks"],
  ["◈", "Agents"], ["▤", "Deliverables"], ["▥", "Reports"], ["⚙", "Settings"],
];

function Cat({ agent, small = false }: { agent: Agent; small?: boolean }) {
  return <span className={`cat cat-${agent.color} cat-status-${(agent.backendStatus ?? "CONNECTING").toLowerCase()}${small ? " cat-small" : ""}`} aria-hidden="true"><span>{agent.cat}</span></span>;
}

function getAgentRoom(agent: Agent, index: number) {
  if (agent.backendStatus === "AVAILABLE") return index % 2 ? "game" : "lounge";
  if (agent.backendStatus === "IDLE") return "focus";
  if (agent.backendStatus === "PAUSED") return "lounge";
  if (agent.backendStatus === "CONNECTING") {
    if (agent.role.includes("PM") || agent.role.includes("BA") || agent.role.includes("Senior")) return "meeting";
    if (agent.role.includes("Designer")) return "studio";
    if (agent.role.includes("QA")) return "qa";
    if (agent.role.includes("DevOps")) return "ops";
    return "work";
  }
  if (agent.role.includes("PM") || agent.role.includes("BA") || agent.role.includes("Senior")) return "meeting";
  if (agent.role.includes("Designer")) return "studio";
  if (agent.role.includes("QA")) return "qa";
  if (agent.role.includes("DevOps")) return "ops";
  return "work";
}

function agentRoomLabel(room: string) {
  return ({ meeting: "Meeting Room", lounge: "Kitchen & Lounge", game: "Game Room", focus: "Focus Room", studio: "Creative Studio", qa: "QA Lab", ops: "Ops Room", work: "Open Work Area" } as Record<string, string>)[room] ?? "Open Work Area";
}

function RoomAgent({ agent, onSelect, index = 0, centered = false, walking = false }: { agent: Agent; onSelect: (name: string) => void; index?: number; centered?: boolean; walking?: boolean }) {
  return <button type="button" data-office-agent={agent.name} className={`room-agent room-agent-${agent.name.toLowerCase()}${agent.selected ? " room-agent-selected" : ""}`} style={{ left: centered ? "50%" : `${8 + index * 27}%`, bottom: "2px", transform: centered ? "translateX(-50%)" : undefined, visibility: walking ? "hidden" : undefined }} aria-label={`${agent.name}, ${agent.status}. ${agent.activity}${agent.selected ? ". Dipilih" : ". Pilih agent"}`} aria-pressed={agent.selected} title={`${agent.name} · ${agent.status}${agent.selected ? " · Dipilih" : ""}`} onClick={() => onSelect(agent.name)}><Cat agent={agent} small/><small>{agent.name}</small></button>;
}

function getWorkPlan(events?: TaskEvent[]) {
  const event = events?.find((item) => item.type === "PLAN_READY");
  if (!event) return null;
  try { return JSON.parse(event.message) as WorkPlan; } catch { return null; }
}

function getImplementationReview(events?: TaskEvent[]): ImplementationReview | null {
  const event = events?.find((item) => item.type === "IMPLEMENTATION_READY");
  if (!event) return null;
  try { return JSON.parse(event.message) as ImplementationReview; } catch { return null; }
}

function getQAReview(events?: TaskEvent[]): QAReviewRecord | null {
  const event = events?.find((item) => item.type === "QA_REVIEW_READY");
  if (!event) return null;
  try { return JSON.parse(event.message) as QAReviewRecord; } catch { return null; }
}

function getDevOpsReview(events?: TaskEvent[]): DevOpsReviewRecord | null {
  const event = events?.find((item) => item.type === "DEVOPS_REVIEW_READY");
  if (!event) return null;
  try { return JSON.parse(event.message) as DevOpsReviewRecord; } catch { return null; }
}

function getBAAnalysis(events?: TaskEvent[]): BAAnalysisRecord | null {
  const event = events?.find((item) => item.type === "BA_ANALYSIS_READY");
  if (!event) return null;
  try { return JSON.parse(event.message) as BAAnalysisRecord; } catch { return null; }
}

function getTechnicalReview(events?: TaskEvent[]): TechnicalReviewRecord | null {
  const event = events?.find((item) => item.type === "PIKO_REVIEW_READY");
  if (!event) return null;
  try { return JSON.parse(event.message) as TechnicalReviewRecord; } catch { return null; }
}

function getDesignBrief(events?: TaskEvent[]): DesignBriefRecord | null {
  const event = events?.find((item) => item.type === "DESIGN_BRIEF_READY");
  if (!event) return null;
  try { return JSON.parse(event.message) as DesignBriefRecord; } catch { return null; }
}

function taskStatusLabel(status: string, approvals?: ApprovalRecord[]) {
  const pendingAction = approvals?.find((item) => item.status === "PENDING")?.action;
  if (status === "WAITING_APPROVAL" && pendingAction === "APPROVE_DESIGN_BRIEF") return "Menunggu persetujuan desain";
  if (status === "WAITING_APPROVAL" && pendingAction === "REVIEW_IMPLEMENTATION") return "Menunggu review hasil";
  return ({ QUEUED: "Dalam antrean", PLANNING: "Momo menyusun rencana", IN_PROGRESS: "Kiki mengerjakan", WAITING_APPROVAL: "Menunggu persetujuan rencana", APPROVED: "Rencana disetujui", REVIEW: "Menunggu review hasil", COMPLETED: "Selesai", BLOCKED: "Terblokir" } as Record<string, string>)[status] ?? status;
}

function approvalPrompt(action: string) { return action === "REVIEW_IMPLEMENTATION" ? "Apakah hasil implementasi sudah sesuai?" : action === "APPROVE_DESIGN_BRIEF" ? "Apakah brief desain Mochi sudah sesuai?" : "Apakah rencana ini sudah sesuai?"; }
function approvalAcceptLabel(action: string) { return action === "REVIEW_IMPLEMENTATION" ? "Setujui hasil" : action === "APPROVE_DESIGN_BRIEF" ? "Setujui desain" : "Setujui rencana"; }
function approvalRejectLabel(action: string) { return action === "REVIEW_IMPLEMENTATION" ? "Minta perubahan" : action === "APPROVE_DESIGN_BRIEF" ? "Minta revisi desain" : "Minta revisi"; }
function reportStatusName(status: string) { return ({ DRAFT: "Draft", QUEUED: "Dalam antrean", PLANNING: "Perencanaan", IN_PROGRESS: "Dikerjakan", WAITING_APPROVAL: "Menunggu persetujuan", APPROVED: "Disetujui", REVIEW: "Review hasil", COMPLETED: "Selesai", BLOCKED: "Terblokir", CANCELLED: "Dibatalkan" } as Record<string, string>)[status] ?? status; }
function agentDisplayName(agentId: string) { return ({ momo: "Momo · PM", mimi: "Mimi · BA/SA", piko: "Piko · Senior Dev", kiki: "Kiki · Developer", mochi: "Mochi · Designer", chiko: "Chiko · QA", neko: "Neko · DevOps" } as Record<string, string>)[agentId] ?? agentId; }
function formatTokens(value: number) { return new Intl.NumberFormat("id-ID").format(value); }
function AIUsageCard({ usage }: { usage?: ReportSummary["aiUsage"] }) {
  if (!usage) return null;
  return <section className="workspace-card ai-usage-card"><h2>Pemakaian token AI</h2><p className="report-note">Akumulasi dari respons provider yang mengirim data usage. Jumlah token bukan estimasi biaya; tarif bergantung pada provider dan model.</p><div className="ai-usage-total"><div><span>Total token tercatat</span><b>{formatTokens(usage.totalTokens)}</b></div><small>{formatTokens(usage.promptTokens)} prompt · {formatTokens(usage.completionTokens)} completion</small><small>{formatTokens(usage.calls)} respons tercatat · {formatTokens(usage.reportedCalls)} menyertakan rincian token</small></div>{usage.byAgent.length > 0 ? <div className="ai-usage-list">{usage.byAgent.map((agent) => <div className="ai-usage-row" key={agent.agentId}><span><b>{agentDisplayName(agent.agentId)}</b><small>{agent.models.join(", ") || "Model tidak tercatat"} · {agent.calls} respons</small></span><strong>{formatTokens(agent.totalTokens)} token</strong><small>{formatTokens(agent.promptTokens)} prompt · {formatTokens(agent.completionTokens)} completion · data dari {agent.reportedCalls}/{agent.calls} respons</small></div>)}</div> : <p className="empty-tasks">Belum ada respons provider yang tercatat.</p>}</section>;
}
function taskAttentionAge(task: TaskRecord) {
  if (!task.updatedAt || !["QUEUED", "PLANNING", "IN_PROGRESS"].includes(task.status)) return "";
  const elapsedMinutes = Math.floor((Date.now() - new Date(task.updatedAt).getTime()) / 60_000);
  if (!Number.isFinite(elapsedMinutes) || elapsedMinutes < 15) return "";
  return elapsedMinutes < 60 ? `${elapsedMinutes} menit` : `${Math.floor(elapsedMinutes / 60)} jam`;
}
function composeTaskBrief(input: { kind: string; scope: string; objective: string; criteria: string; constraints: string }) {
  const kinds: Record<string, string> = { FEATURE: "Fitur baru", BUG: "Perbaikan bug", REFACTOR: "Refactor", DESIGN: "Desain/UI", OTHER: "Pekerjaan lain" };
  const scopes: Record<string, string> = { FULL_STACK: "Full-stack", FRONTEND: "Frontend saja", BACKEND: "Backend saja", OTHER: "Lainnya / tentukan dari brief" };
  const criteria = input.criteria.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => `- ${line}`);
  return [
    `Jenis pekerjaan: ${kinds[input.kind] ?? input.kind}`,
    `Cakupan: ${scopes[input.scope] ?? input.scope}`,
    `Tujuan dan kebutuhan:\n${input.objective.trim()}`,
    ...(criteria.length ? [`Kriteria penerimaan:\n${criteria.join("\n")}`] : []),
    ...(input.constraints.trim() ? [`Batasan dan catatan:\n${input.constraints.trim()}`] : []),
  ].join("\n\n");
}
const taskBriefTemplates = [
  {
    label: "Backend / API",
    kind: "FEATURE",
    scope: "BACKEND",
    objective: "Kebutuhan backend/API yang ingin dibuat atau diperbaiki:\n\nPerilaku saat ini dan perilaku yang diharapkan:\n\nAturan bisnis, pengguna API, serta data yang terlibat:\n\nEndpoint atau modul terkait (jika diketahui):",
    criteria: "Input divalidasi sesuai aturan bisnis\nResponse sukses dan error mengikuti pola API project\nPerubahan tetap pada backend; dependensi di luar cakupan dijelaskan sebelum implementasi",
    constraints: "Jangan mengubah kontrak API atau skema database tanpa menjelaskan dampak dan meminta persetujuan pada rencana. Isi atau hapus bagian contoh yang tidak relevan.",
  },
  {
    label: "Frontend / UI",
    kind: "FEATURE",
    scope: "FRONTEND",
    objective: "Halaman atau komponen UI yang ingin dibuat atau diperbaiki:\n\nPengguna dan tujuan layar:\n\nPerilaku saat ini dan perilaku yang diharapkan:\n\nState yang perlu ditangani (loading, kosong, error, sukses):",
    criteria: "Tampilan mengikuti pola komponen yang sudah ada\nState loading, kosong, dan error terlihat jelas\nLayout tetap dapat digunakan pada layar kecil dan navigasi keyboard",
    constraints: "Fokus pada frontend. Jangan mengubah endpoint/backend kecuali ada dependensi yang dijelaskan dan disetujui. Isi atau hapus bagian contoh yang tidak relevan.",
  },
] as const;
function taskEventName(type: string) { return ({ TASK_RECEIVED: "Brief diterima", BA_ANALYSIS_STARTED: "Mimi mulai analisis", BA_ANALYSIS_READY: "Analisis Mimi selesai", PLANNING_STARTED: "Momo mulai menyusun rencana", PIKO_REVIEW_STARTED: "Piko mulai review teknis", PIKO_REVIEW_READY: "Review teknis Piko selesai", PIKO_REVIEW_FAILED: "Review teknis Piko gagal", PLAN_READY: "Rencana Momo siap", PLAN_APPROVED: "Rencana disetujui", PLAN_REVISION_REQUESTED: "Revisi rencana diminta", DESIGN_BRIEF_STARTED: "Mochi mulai menyusun brief desain", DESIGN_BRIEF_READY: "Brief desain Mochi siap", DESIGN_BRIEF_APPROVED: "Brief desain disetujui", DESIGN_REVISION_REQUESTED: "Revisi desain diminta", DESIGN_BRIEF_FAILED: "Brief desain gagal", EXECUTION_STARTED: "Kiki mulai implementasi", WORKTREE_CREATED: "Workspace implementasi disiapkan", QA_REVIEW_STARTED: "Chiko mulai review", QA_REVIEW_READY: "Review Chiko selesai", QA_REVIEW_FAILED: "Review Chiko gagal", DEVOPS_REVIEW_STARTED: "Neko mulai review operasional", DEVOPS_REVIEW_READY: "Review operasional Neko selesai", DEVOPS_REVIEW_FAILED: "Review operasional Neko gagal", IMPLEMENTATION_READY: "Hasil implementasi siap ditinjau", IMPLEMENTATION_APPROVED: "Hasil implementasi disetujui", IMPLEMENTATION_REVISION_REQUESTED: "Perubahan implementasi diminta", TASK_BLOCKED: "Tugas terblokir", TASK_REQUEUED: "Tugas dikirim ulang", TASK_CANCELLED: "Tugas dibatalkan", TASK_RECOVERED_AFTER_RESTART: "Task perlu ditinjau setelah restart", TASK_REQUEUED_AFTER_RESTART: "Task antre dimasukkan kembali", QUEUE_UNAVAILABLE: "Antrean tidak tersedia" } as Record<string, string>)[type] ?? type.replaceAll("_", " ").toLowerCase(); }

function latestBlockReason(task: TaskRecord) {
  return [...(task.events ?? [])]
    .filter((event) => ["TASK_BLOCKED", "TASK_RECOVERED_AFTER_RESTART", "QUEUE_UNAVAILABLE"].includes(event.type))
    .sort((left, right) => new Date(right.createdAt ?? 0).getTime() - new Date(left.createdAt ?? 0).getTime())[0];
}

function blockedSettingsDestination(message: string): "Settings" | "Projects" | null {
  if (/(OPENAI_API_KEY|api key|provider|model)/i.test(message)) return "Settings";
  if (/(repository|git|worktree|folder|path)/i.test(message)) return "Projects";
  return null;
}

function retryAgentName(task: TaskRecord) {
  const latest = task.approvals?.[0];
  if (latest?.action === "APPROVE_DESIGN_BRIEF" && latest.status === "REJECTED") return "Mochi";
  if (latest?.action === "APPROVE_DESIGN_BRIEF" && latest.status === "APPROVED") return "Kiki";
  const plan = getWorkPlan(task.events);
  if (latest?.action === "APPROVE_WORK_PLAN" && latest.status === "APPROVED" && plan?.steps.some((step) => step.agent === "Mochi") && !getDesignBrief(task.events)) return "Mochi";
  return latest?.action === "APPROVE_WORK_PLAN" && latest.status === "APPROVED" || latest?.action === "REVIEW_IMPLEMENTATION" && latest.status === "REJECTED" ? "Kiki" : "Momo";
}

function TaskList({ tasks, onOpen, onRetry, onCancel, onDecision, onNavigate, emptyMessage }: { tasks: TaskRecord[]; onOpen: () => void; onRetry?: (taskId: string) => void; onCancel?: (taskId: string) => void; onDecision?: (taskId: string, approvalId: string, decision: "APPROVE" | "REJECT", action: string) => void; onNavigate?: (page: "Settings" | "Projects") => void; emptyMessage?: string }) {
  if (!tasks.length) return <p className="empty-tasks">{emptyMessage ?? "Belum ada tugas."}</p>;
  return <div className="task-list">{tasks.map((task) => {
    const plan = getWorkPlan(task.events);
    const implementation = getImplementationReview(task.events);
    const qaReview = getQAReview(task.events);
    const qaFailure = task.events?.find((event) => event.type === "QA_REVIEW_FAILED");
    const devOpsReview = getDevOpsReview(task.events);
    const devOpsFailure = task.events?.find((event) => event.type === "DEVOPS_REVIEW_FAILED");
    const baAnalysis = getBAAnalysis(task.events);
    const technicalReview = getTechnicalReview(task.events);
    const technicalReviewFailure = task.events?.find((event) => event.type === "PIKO_REVIEW_FAILED");
    const designBrief = getDesignBrief(task.events);
    const designFailure = task.events?.find((event) => event.type === "DESIGN_BRIEF_FAILED");
    const approval = task.approvals?.find((item) => item.status === "PENDING");
    const attentionAge = taskAttentionAge(task);
    const blockReason = task.status === "BLOCKED" ? latestBlockReason(task) : undefined;
    const remediationPage = blockReason ? blockedSettingsDestination(blockReason.message) : null;
    const reviewingImplementation = approval?.action === "REVIEW_IMPLEMENTATION";
    const reviewingDesign = approval?.action === "APPROVE_DESIGN_BRIEF";
    const timeline = (task.events ?? []).filter((event) => event.type !== "AI_USAGE_RECORDED").sort((left, right) => new Date(left.createdAt ?? 0).getTime() - new Date(right.createdAt ?? 0).getTime());
    return <article className="task-item" key={task.id}>
      <div className="task-row"><span className="task-row-icon">☷</span><div className="task-row-copy"><b>{task.title}</b><small>{task.project?.name ?? "Client Portal"} · {new Date(task.createdAt).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small></div><span className={`task-status task-status-${task.status.toLowerCase()}`}>{taskStatusLabel(task.status, task.approvals)}</span></div>
      {attentionAge && <p className="task-stale-note" role="status">Perhatian · status belum berubah {attentionAge}. Periksa timeline, API, dan koneksi provider sebelum mengambil tindakan.</p>}
      {blockReason && <div className="task-blocked-reason"><b>{taskEventName(blockReason.type)}</b><p title={blockReason.message}>{blockReason.message}</p><small>Baca riwayat proses di bawah untuk konteks tambahan sebelum mengirim ulang.</small>{remediationPage && onNavigate && <button type="button" onClick={() => onNavigate(remediationPage)}>Buka {remediationPage === "Settings" ? "Settings AI" : "pengaturan project"} →</button>}</div>}
      {timeline.length > 0 && <details className="task-timeline"><summary>Riwayat proses · {timeline.length} aktivitas</summary><ol>{timeline.map((event, index) => { const message = event.message.trim().startsWith("{") ? "" : event.message; return <li key={`${event.type}-${event.createdAt ?? "unknown"}-${index}`}><span className="timeline-dot"/><div><b>{taskEventName(event.type)}</b>{event.createdAt && <time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>}{message && <p>{message.length > (event.type === "WORKTREE_CREATED" ? 600 : 180) ? `${message.slice(0, event.type === "WORKTREE_CREATED" ? 597 : 177)}…` : message}</p>}</div></li>; })}</ol></details>}
      {baAnalysis && <details className="ba-analysis"><summary>Analisis kebutuhan Mimi</summary><p>{baAnalysis.summary}</p><b>Kebutuhan</b><ul>{baAnalysis.requirements.map((item, index) => <li key={`req-${index}`}>{item}</li>)}</ul>{baAnalysis.assumptions.length > 0 && <><b>Asumsi yang perlu dikonfirmasi</b><ul>{baAnalysis.assumptions.map((item, index) => <li key={`assumption-${index}`}>{item}</li>)}</ul></>}{baAnalysis.questions.length > 0 && <><b>Pertanyaan klarifikasi</b><ul>{baAnalysis.questions.map((item, index) => <li key={`question-${index}`}>{item}</li>)}</ul></>}</details>}
      {technicalReview && <details className={`piko-review${technicalReview.readiness === "READY" && !technicalReview.findings.some((finding) => finding.severity === "BLOCKER" || finding.severity === "MAJOR") ? "" : " piko-review-risk"}`} open={technicalReview.readiness !== "READY" || technicalReview.findings.some((finding) => finding.severity === "BLOCKER" || finding.severity === "MAJOR")}><summary>Review teknis Piko · {technicalReview.readiness.replaceAll("_", " ")} · {technicalReview.findings.length} temuan</summary>{(technicalReview.readiness !== "READY" || technicalReview.findings.some((finding) => finding.severity === "BLOCKER" || finding.severity === "MAJOR")) && <p className="piko-risk-callout">Periksa risiko Piko sebelum menyetujui. Aplikasi akan meminta konfirmasi tambahan jika Anda melanjutkan.</p>}<p>{technicalReview.summary}</p>{technicalReview.findings.length > 0 && <ul>{technicalReview.findings.map((finding, index) => <li key={`${finding.topic}-${index}`}><span className={`piko-severity piko-${finding.severity.toLowerCase()}`}>{finding.severity}</span><b>{finding.topic}</b><span>{finding.detail}</span><small>Rekomendasi: {finding.recommendation}</small></li>)}</ul>}<small>Tinjauan teknis AI sebelum persetujuan; tidak menjalankan kode atau test.</small></details>}
      {technicalReviewFailure && <p className="task-action-error">Review teknis Piko tidak tersedia: {technicalReviewFailure.message}</p>}
      {designBrief && <details className="design-brief" open={reviewingDesign}><summary>Brief desain Mochi · {designBrief.screens.length} layar</summary><p>{designBrief.summary}</p>{designBrief.userFlows.length > 0 && <><b>Alur pengguna</b><ul>{designBrief.userFlows.map((flow, index) => <li key={`flow-${index}`}>{flow}</li>)}</ul></>}{designBrief.screens.length > 0 && <><b>Rancangan layar</b><ul>{designBrief.screens.map((screen, index) => <li key={`${screen.name}-${index}`}><strong>{screen.name}</strong> — {screen.purpose}{screen.keyElements.length > 0 && <small>{screen.keyElements.join(" · ")}</small>}</li>)}</ul></>}<b>Arah visual</b><p>{designBrief.visualDirection}</p>{designBrief.responsiveNotes.length > 0 && <><b>Responsivitas</b><ul>{designBrief.responsiveNotes.map((note, index) => <li key={`responsive-${index}`}>{note}</li>)}</ul></>}{designBrief.accessibilityNotes.length > 0 && <><b>Aksesibilitas</b><ul>{designBrief.accessibilityNotes.map((note, index) => <li key={`accessibility-${index}`}>{note}</li>)}</ul></>}<small>Brief desain ini menjadi masukan bagi Kiki; bukan file desain visual atau Figma.</small></details>}
      {approval && reviewingDesign && onDecision && <div className="approval-actions"><span>{approvalPrompt(approval.action)}</span><button type="button" className="approve-button" onClick={() => onDecision(task.id, approval.id, "APPROVE", approval.action)}>{approvalAcceptLabel(approval.action)}</button><button type="button" className="reject-button" onClick={() => onDecision(task.id, approval.id, "REJECT", approval.action)}>{approvalRejectLabel(approval.action)}</button></div>}
      {designFailure && <p className="task-action-error">Brief desain Mochi tidak tersedia: {designFailure.message}</p>}
      {qaReview && <details className="qa-review"><summary>Review statis Chiko · {qaReview.findings.length ? `${qaReview.findings.length} temuan` : "tanpa temuan"}</summary><p>{qaReview.summary}</p>{qaReview.findings.length ? <ul>{qaReview.findings.map((finding, index) => <li key={`${finding.file}-${index}`}><span className={`qa-severity qa-${finding.severity.toLowerCase()}`}>{finding.severity}</span><code>{finding.file || "Project"}</code><b>{finding.issue}</b><small>Saran: {finding.suggestion}</small></li>)}</ul> : <p>Chiko tidak menemukan masalah dari pemeriksaan statis.</p>}<small>Review AI berdasarkan diff dan kriteria penerimaan. Test otomatis belum dijalankan.</small></details>}
      {qaFailure && <p className="task-action-error">Review Chiko tidak tersedia: {qaFailure.message}</p>}
      {devOpsReview && <details className="neko-review" open={devOpsReview.readiness === "NEEDS_ATTENTION" || devOpsReview.checklist.some((item) => item.status === "NEEDS_WORK")}><summary>Review operasional Neko · {devOpsReview.readiness === "READY" ? "Siap" : "Perlu perhatian"}</summary><p>{devOpsReview.summary}</p>{devOpsReview.checklist.length > 0 && <ul>{devOpsReview.checklist.map((item, index) => <li key={`${item.area}-${index}`}><span className={`neko-check neko-${item.status.toLowerCase()}`}>{item.status === "READY" ? "SIAP" : item.status === "NEEDS_WORK" ? "PERLU TINDAKAN" : "N/A"}</span><b>{item.area}</b><span>{item.detail}</span>{item.recommendation && <small>Rekomendasi: {item.recommendation}</small>}</li>)}</ul>}<small>Review statis; deployment, test, dan command tidak dijalankan.</small></details>}
      {devOpsFailure && <p className="task-action-error">Review Neko tidak tersedia: {devOpsFailure.message}</p>}
      {implementation && <details className="plan-details"><summary>Tinjau hasil kerja Kiki</summary><p>{implementation.summary}</p><p><b>Branch:</b> <code>{implementation.branch}</code></p><p><b>Workspace lokal:</b> <code>{implementation.worktreePath}</code></p><p><b>File yang berubah:</b> {implementation.files.join(", ")}</p><pre>{implementation.diffStat}</pre><details className="implementation-diff"><summary>Lihat perubahan kode</summary><pre>{implementation.diff}</pre></details><small>Perubahan dibuat di workspace Git terisolasi. Aplikasi belum menjalankan test atau merge ke branch utama.</small></details>}
      {plan && <details className="plan-details"><summary>Lihat rencana kerja dari Momo</summary><p>{plan.summary}</p><ol>{plan.steps.map((step, index) => <li key={`${index}-${step.title}`}><b>{step.title}</b><span>{step.agent} · {step.purpose}</span>{step.acceptanceCriteria.length > 0 && <small>Kriteria: {step.acceptanceCriteria.join(" · ")}</small>}</li>)}</ol>{plan.questions.length > 0 && <div className="plan-questions"><b>Perlu klarifikasi</b>{plan.questions.map((question) => <p key={question}>{question}</p>)}</div>}{approval?.action === "APPROVE_WORK_PLAN" && onDecision && <div className="approval-actions"><span>{approvalPrompt(approval.action)}</span><button type="button" className="approve-button" onClick={() => onDecision(task.id, approval.id, "APPROVE", approval.action)}>{approvalAcceptLabel(approval.action)}</button><button type="button" className="reject-button" onClick={() => onDecision(task.id, approval.id, "REJECT", approval.action)}>{approvalRejectLabel(approval.action)}</button></div>}</details>}
      {approval && reviewingImplementation && onDecision && <div className="approval-actions"><span>Tinjau perubahan Kiki di workspace terisolasi.</span><button type="button" className="approve-button" onClick={() => onDecision(task.id, approval.id, "APPROVE", approval.action)}>Setujui hasil</button><button type="button" className="reject-button" onClick={() => onDecision(task.id, approval.id, "REJECT", approval.action)}>Minta perubahan</button></div>}
      {task.status === "BLOCKED" && <button type="button" className="retry-task" onClick={() => onRetry ? onRetry(task.id) : onOpen()}>Kirim ulang ke {retryAgentName(task)} →</button>}
      {["QUEUED", "PLANNING", "IN_PROGRESS", "WAITING_APPROVAL", "REVIEW", "BLOCKED"].includes(task.status) && onCancel && <button type="button" className="cancel-task" onClick={() => onCancel(task.id)}>Batalkan tugas</button>}
    </article>;
  })}</div>;
}

function NotificationCenter({ tasks, total, projectId, onOpenTask, onViewAll }: { tasks: TaskRecord[]; total: number; projectId: string; onOpenTask: (task: TaskRecord) => void; onViewAll: () => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const notifications = tasks
    .filter((task) => !projectId || task.project?.id === projectId)
    .filter((task) => ["WAITING_APPROVAL", "REVIEW", "BLOCKED"].includes(task.status))
    .sort((left, right) => new Date(right.updatedAt ?? right.createdAt).getTime() - new Date(left.updatedAt ?? left.createdAt).getTime());

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return <div className="notification-menu" ref={rootRef}>
    <button type="button" className="icon-button" aria-label={`Notifikasi: ${total} task perlu tindakan`} aria-expanded={open} aria-controls="notification-panel" title={`${total} task perlu tindakan`} onClick={() => setOpen((value) => !value)}>♧{total > 0 && <span className="notification-badge">{total > 99 ? "99+" : total}</span>}</button>
    {open && <section className="notification-panel" id="notification-panel" aria-label="Task yang perlu tindakan"><header><div><b>Perlu tindakan</b><small>{total} task · {projectId ? "project aktif" : "semua project"}</small></div><button type="button" onClick={() => setOpen(false)} aria-label="Tutup notifikasi">×</button></header>{notifications.length ? <div className="notification-list">{notifications.slice(0, 8).map((task) => {
      const blockedReason = task.status === "BLOCKED" ? latestBlockReason(task)?.message : undefined;
      const title = task.status === "BLOCKED" ? "Terblokir · perlu ditinjau" : taskStatusLabel(task.status, task.approvals);
      return <button className="notification-item" type="button" key={task.id} onClick={() => { setOpen(false); onOpenTask(task); }}><span className={`notification-item-icon${task.status === "BLOCKED" ? " notification-item-blocked" : ""}`}>{task.status === "BLOCKED" ? "!" : "◷"}</span><span className="notification-item-copy"><b>{task.title}</b><small>{task.project?.name ?? "Project"} · {title}</small>{blockedReason && <small className="notification-reason">{blockedReason}</small>}</span><span className="notification-arrow">›</span></button>;
    })}</div> : <p className="notification-empty">Tidak ada task yang menunggu keputusan atau terblokir.</p>}{total > 0 && <button type="button" className="notification-view-all" onClick={() => { setOpen(false); onViewAll(); }}>Lihat semua task yang perlu tindakan →</button>}</section>}
  </div>;
}

export default function Home() {
  const [activeNav, setActiveNav] = useState("Virtual Office");
  const [selectedAgentName, setSelectedAgentName] = useState("Piko");
  const [floorZoom, setFloorZoom] = useState(100);
  const [agentRecords, setAgentRecords] = useState<AgentRecord[]>([]);
  const [brief, setBrief] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskKind, setTaskKind] = useState("FEATURE");
  const [taskScope, setTaskScope] = useState("FULL_STACK");
  const [acceptanceCriteria, setAcceptanceCriteria] = useState("");
  const [taskConstraints, setTaskConstraints] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [notificationTasks, setNotificationTasks] = useState<TaskRecord[]>([]);
  const [notificationTotal, setNotificationTotal] = useState(0);
  const [deliverables, setDeliverables] = useState<DeliverableRecord[]>([]);
  const [deliverablesPage, setDeliverablesPage] = useState(1);
  const [deliverablesPageCount, setDeliverablesPageCount] = useState(0);
  const [deliverablesTotal, setDeliverablesTotal] = useState(0);
  const [deliverablesLoading, setDeliverablesLoading] = useState(false);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState("");
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [repositoryPath, setRepositoryPath] = useState("");
  const [projectError, setProjectError] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);
  const [choosingRepositoryFolder, setChoosingRepositoryFolder] = useState(false);
  const [projectStatusUpdating, setProjectStatusUpdating] = useState(false);
  const [repositoryStatus, setRepositoryStatus] = useState<{ projectId: string; data: RepositoryStatus } | null>(null);
  const [checkingRepository, setCheckingRepository] = useState(false);
  const [taskApiReady, setTaskApiReady] = useState(true);
  const [taskActionError, setTaskActionError] = useState("");
  const [reportData, setReportData] = useState<ReportSummary | null>(null);
  const [reportError, setReportError] = useState("");
  const [reportLoading, setReportLoading] = useState(false);
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");
  const [taskSearch, setTaskSearch] = useState("");
  const [taskSearchId, setTaskSearchId] = useState("");
  const [taskFilter, setTaskFilter] = useState("ALL");
  const [taskPage, setTaskPage] = useState(1);
  const [taskPageCount, setTaskPageCount] = useState(0);
  const [taskPageTotal, setTaskPageTotal] = useState(0);
  const [taskPageData, setTaskPageData] = useState<TaskRecord[]>([]);
  const [taskPageLoading, setTaskPageLoading] = useState(false);
  const [taskPageError, setTaskPageError] = useState("");
  const [taskPageRefresh, setTaskPageRefresh] = useState(0);
  const [aiSettings, setAiSettings] = useState<AISettingsRecord | null>(null);
  const [settingsApiReady, setSettingsApiReady] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [healthData, setHealthData] = useState<HealthRecord | null>(null);
  const [settingsRefresh, setSettingsRefresh] = useState(0);
  const [providerCheck, setProviderCheck] = useState<ProviderCheckResult | null>(null);
  const [providerCheckLoading, setProviderCheckLoading] = useState(false);
  const [providerCheckError, setProviderCheckError] = useState("");
  const [providerBaseUrl, setProviderBaseUrl] = useState("http://localhost:20128/v1");
  const [providerModel, setProviderModel] = useState("deepseek");
  const [providerApiKey, setProviderApiKey] = useState("");
  const [providerFormDirty, setProviderFormDirty] = useState(false);
  const [providerSaving, setProviderSaving] = useState(false);
  const [providerSaveMessage, setProviderSaveMessage] = useState("");
  const [providerSaveError, setProviderSaveError] = useState("");
  const [reduceAnimations, setReduceAnimations] = useState(false);
  const [motionPreferenceLoaded, setMotionPreferenceLoaded] = useState(false);
  const [officeWalkers, setOfficeWalkers] = useState<OfficeWalker[]>([]);
  const floorplanRef = useRef<HTMLElement | null>(null);
  const officePositionsRef = useRef(new Map<string, OfficeAgentPosition>());
  const officeWalkTimeoutsRef = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    if (activeNav !== "Virtual Office") {
      officePositionsRef.current.clear();
      setOfficeWalkers([]);
      return;
    }
    const floorplan = floorplanRef.current;
    if (!floorplan) return;

    const currentPositions = new Map<string, OfficeAgentPosition>();
    floorplan.querySelectorAll<HTMLElement>("[data-office-agent]").forEach((element) => {
      const name = element.dataset.officeAgent;
      const room = element.closest<HTMLElement>(".room");
      if (!name || !room) return;
      const rect = element.getBoundingClientRect();
      currentPositions.set(name, { left: rect.left, top: rect.top, room: room.className });
    });
    const previousPositions = officePositionsRef.current;
    officePositionsRef.current = currentPositions;

    const reducedBySystem = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceAnimations || reducedBySystem) {
      for (const timeout of officeWalkTimeoutsRef.current.values()) window.clearTimeout(timeout);
      officeWalkTimeoutsRef.current.clear();
      setOfficeWalkers([]);
      return;
    }

    const hallway = floorplan.querySelector<HTMLElement>(".hallway")?.getBoundingClientRect();
    if (!hallway) return;
    const hallwayCenterY = hallway.top + hallway.height / 2;
    const agentByName = new Map(agents.map((agent) => [agent.name, agent]));
    const moves: OfficeWalker[] = [];
    for (const [name, destination] of currentPositions) {
      const source = previousPositions.get(name);
      const agent = agentByName.get(name);
      if (!source || source.room === destination.room || !agent) continue;
      const id = `${name}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      moves.push({
        id, name, cat: agent.cat, color: agent.color,
        left: source.left, top: source.top, room: destination.room,
        hallStartX: 0, hallStartY: hallwayCenterY - source.top,
        hallEndX: destination.left - source.left, hallEndY: hallwayCenterY - source.top,
        endX: destination.left - source.left, endY: destination.top - source.top,
      });
    }
    if (!moves.length) return;
    setOfficeWalkers((current) => [...current.filter((walker) => !moves.some((move) => move.name === walker.name)), ...moves]);
    for (const move of moves) {
      const timeout = window.setTimeout(() => {
        setOfficeWalkers((current) => current.filter((walker) => walker.id !== move.id));
        officeWalkTimeoutsRef.current.delete(move.id);
      }, 1_250);
      officeWalkTimeoutsRef.current.set(move.id, timeout);
    }
  }, [activeNav, agentRecords, floorZoom, reduceAnimations]);

  useEffect(() => () => {
    for (const timeout of officeWalkTimeoutsRef.current.values()) window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    try { setReduceAnimations(window.localStorage.getItem(REDUCE_MOTION_STORAGE_KEY) === "true"); } catch { /* Use the operating system preference when browser storage is unavailable. */ }
    setMotionPreferenceLoaded(true);
  }, []);

  useEffect(() => {
    if (!motionPreferenceLoaded) return;
    try { window.localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, String(reduceAnimations)); } catch { /* The toggle still applies for this page session. */ }
  }, [motionPreferenceLoaded, reduceAnimations]);

  useEffect(() => {
    let loadingTasks = false;
    const loadTasks = () => {
      if (loadingTasks) return;
      loadingTasks = true;
      fetch(`${API_URL}/tasks`).then((response) => {
        if (!response.ok) throw new Error("API unavailable");
        return response.json() as Promise<TaskRecord[]>;
      }).then((records) => { setTasks(records); setTaskApiReady(true); }).catch(() => setTaskApiReady(false)).finally(() => { loadingTasks = false; });
    };
    loadTasks();
    fetch(`${API_URL}/projects`).then((response) => {
      if (!response.ok) throw new Error("API unavailable");
      return response.json() as Promise<ProjectRecord[]>;
    }).then((records) => {
      setProjects(records);
      let storedSelection = "";
      try { storedSelection = window.localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY) ?? ""; } catch { storedSelection = ""; }
      setActiveProjectId((current) => {
        if (current && records.some((project) => project.id === current)) return current;
        if (storedSelection === ALL_PROJECTS_SELECTION) return "";
        if (storedSelection && records.some((project) => project.id === storedSelection)) return storedSelection;
        return records.find((project) => project.name === "Mad Virtual Intellegent")?.id || records.find((project) => project.name === "Client Portal")?.id || records[0]?.id || "";
      });
    }).catch(() => undefined);
    const loadAgents = () => fetch(`${API_URL}/agents`).then((response) => response.ok ? response.json() as Promise<AgentRecord[]> : []).then(setAgentRecords).catch(() => undefined);
    const loadReportSummary = () => activeNav === "Reports" ? undefined : fetch(`${API_URL}/reports/summary`).then((response) => response.ok ? response.json() as Promise<ReportSummary> : null).then((report) => { if (report) setReportData(report); }).catch(() => undefined);
    void loadAgents();
    void loadReportSummary();
    const taskTimer = window.setInterval(() => { if (document.visibilityState === "visible") loadTasks(); }, 10000);
    const agentTimer = window.setInterval(loadAgents, 5000);
    const reportTimer = window.setInterval(loadReportSummary, 15000);
    return () => { window.clearInterval(taskTimer); window.clearInterval(agentTimer); window.clearInterval(reportTimer); };
  }, [activeNav]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const loadActionableTasks = () => {
      const query = new URLSearchParams();
      if (activeProjectId) query.set("projectId", activeProjectId);
      const suffix = query.toString();
      fetch(`${API_URL}/tasks/actionable${suffix ? `?${suffix}` : ""}`, { signal: controller.signal })
        .then((response) => response.ok ? response.json() as Promise<ActionableTasksResponse> : Promise.reject(new Error("Notifikasi tidak dapat dimuat.")))
        .then((result) => {
          if (!cancelled) {
            setNotificationTasks(result.data);
            setNotificationTotal(result.total);
          }
        })
        .catch((error) => { if (error instanceof Error && error.name === "AbortError") return; });
    };
    loadActionableTasks();
    const timer = window.setInterval(() => {
      if (!cancelled && document.visibilityState === "visible") loadActionableTasks();
    }, 15000);
    return () => { cancelled = true; controller.abort(); window.clearInterval(timer); };
  }, [activeProjectId]);

  useEffect(() => {
    if (!projects.length) return;
    try {
      window.localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, activeProjectId || ALL_PROJECTS_SELECTION);
    } catch { /* Browser storage can be disabled; the selection still works for this session. */ }
  }, [activeProjectId, projects.length]);

  useEffect(() => {
    if (activeNav !== "Reports") return;
    let cancelled = false;
    setReportLoading(true);
    setReportData(null);
    setReportError("");
    fetch(`${API_URL}/reports/summary${reportQuerySuffix(activeProjectId, reportFrom, reportTo)}`).then(async (response) => {
      if (!response.ok) throw new Error("Ringkasan laporan tidak dapat dimuat.");
      return await response.json() as ReportSummary;
    }).then((report) => { if (!cancelled) setReportData(report); }).catch((error) => { if (!cancelled) setReportError(error instanceof Error ? error.message : "Gagal memuat laporan."); }).finally(() => { if (!cancelled) setReportLoading(false); });
    return () => { cancelled = true; };
  }, [activeNav, activeProjectId, reportFrom, reportTo]);

  useEffect(() => {
    if (activeNav !== "Deliverables") return;
    let cancelled = false;
    const loadDeliverables = () => {
      const params = new URLSearchParams({ page: String(deliverablesPage), pageSize: "20" });
      if (activeProjectId) params.set("projectId", activeProjectId);
      setDeliverablesLoading(true);
      fetch(`${API_URL}/deliverables?${params.toString()}`).then(async (response) => {
        if (!response.ok) throw new Error("Daftar hasil pekerjaan tidak dapat dimuat.");
        return await response.json() as DeliverablesResponse;
      }).then((result) => {
        if (!cancelled) {
          setDeliverables(result.data);
          setDeliverablesTotal(result.total);
          setDeliverablesPageCount(result.pageCount);
          if (deliverablesPage > Math.max(1, result.pageCount)) setDeliverablesPage(Math.max(1, result.pageCount));
        }
      }).catch((error) => { if (!cancelled) setTaskActionError(error instanceof Error ? error.message : "Gagal memuat hasil."); }).finally(() => { if (!cancelled) setDeliverablesLoading(false); });
    };
    loadDeliverables();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") loadDeliverables(); }, 15000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [activeNav, activeProjectId, deliverablesPage]);

  useEffect(() => {
    setDeliverablesPage(1);
    setTaskPage(1);
  }, [activeProjectId]);

  useEffect(() => {
    if (activeNav !== "Settings") return;
    let cancelled = false;
    const loadSettings = () => {
      setSettingsLoading(true);
      setSettingsError("");
      Promise.all([fetch(`${API_URL}/health`), fetch(`${API_URL}/settings/ai`)]).then(async ([healthResponse, settingsResponse]) => {
        if (!healthResponse.ok || !settingsResponse.ok) throw new Error("Status layanan belum dapat dibaca.");
        const [health, settings] = await Promise.all([
          healthResponse.json() as Promise<HealthRecord>,
          settingsResponse.json() as Promise<AISettingsRecord>,
        ]);
        return { health, settings };
      }).then(({ health, settings }) => {
        if (cancelled) return;
        setSettingsApiReady(true);
        setHealthData(health);
        setAiSettings(settings);
        if (!providerFormDirty) {
          setProviderBaseUrl(settings.planning.baseUrl);
          setProviderModel(settings.planning.model);
        }
      }).catch((error) => {
        if (!cancelled) { setSettingsApiReady(false); setHealthData(null); setSettingsError(error instanceof Error ? error.message : "Gagal membaca status layanan."); }
      }).finally(() => { if (!cancelled) setSettingsLoading(false); });
    };
    loadSettings();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") loadSettings(); }, 15000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [activeNav, settingsRefresh, providerFormDirty]);

  useEffect(() => {
    if (activeNav !== "Tasks") return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ page: String(taskPage), pageSize: "20", status: taskFilter });
      if (activeProjectId) params.set("projectId", activeProjectId);
      if (taskSearch.trim()) params.set("q", taskSearch.trim());
      if (taskSearchId) params.set("taskId", taskSearchId);
      setTaskPageLoading(true);
      setTaskPageError("");
      fetch(`${API_URL}/tasks/search?${params.toString()}`, { signal: controller.signal }).then(async (response) => {
        if (!response.ok) throw new Error("Daftar tugas tidak dapat dimuat.");
        return await response.json() as TaskSearchResponse;
      }).then((result) => {
        setTaskPageData(result.data);
        setTaskPageTotal(result.total);
        setTaskPageCount(result.pageCount);
        if (taskPage > Math.max(1, result.pageCount)) setTaskPage(Math.max(1, result.pageCount));
        setTaskApiReady(true);
      }).catch((error) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setTaskPageError(error instanceof Error ? error.message : "Gagal memuat daftar tugas.");
      }).finally(() => { if (!controller.signal.aborted) setTaskPageLoading(false); });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [activeNav, activeProjectId, taskFilter, taskPage, taskPageRefresh, taskSearch, taskSearchId]);

  useEffect(() => {
    if (activeNav !== "Tasks") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setTaskPageRefresh((refresh) => refresh + 1);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [activeNav]);

  const agentCards = agents.map((agent) => {
    const record = agentRecords.find((item) => item.name === agent.name);
    const status = record?.status ?? "CONNECTING";
    const currentTask = record?.currentTask;
    const statusLabel: Record<string, string> = { AVAILABLE: "Siap", WORKING: "Bekerja", REVIEWING: "Review", WAITING: "Menunggu persetujuan Anda", IDLE: "Menunggu", PAUSED: "Dijeda", CONNECTING: "Menghubungkan" };
    const taskActivity: Record<string, string> = { momo: "Menyusun rencana", mimi: "Menganalisis kebutuhan", piko: "Meninjau kelayakan teknis", mochi: "Menyiapkan brief desain", kiki: "Mengerjakan implementasi", chiko: "Meninjau kualitas perubahan", neko: "Meninjau kesiapan operasional" };
    const approvalActivity: Record<string, string> = { APPROVE_WORK_PLAN: "Menunggu persetujuan rencana", APPROVE_DESIGN_BRIEF: "Menunggu persetujuan desain", REVIEW_IMPLEMENTATION: "Menunggu review hasil" };
    const activity = currentTask && record?.approvalAction
      ? `${approvalActivity[record.approvalAction] ?? "Menunggu keputusan Anda"}: ${currentTask.title}`
      : currentTask
        ? `${taskActivity[record?.id ?? ""] ?? (currentTask.status === "PLANNING" ? "Menyusun rencana" : currentTask.status === "REVIEW" ? "Menunggu review hasil" : "Mengerjakan")}: ${currentTask.title}`
      : status === "AVAILABLE" ? "Siap menerima tugas" : status === "PAUSED" ? "Aktivitas dijeda" : status === "CONNECTING" ? "Menunggu koneksi backend" : "Memperbarui status pekerjaan";
    return { ...agent, status: statusLabel[status] ?? status, backendStatus: status, activity, currentProject: currentTask?.project.name, approvalAction: record?.approvalAction, selected: selectedAgentName === agent.name };
  });
  const selected = agentCards.find((agent) => agent.name === selectedAgentName) ?? agentCards[2];
  const selectedRoomLabel = agentRoomLabel(getAgentRoom(selected, agentCards.indexOf(selected)));
  const selectedAgentRecord = agentRecords.find((agent) => agent.name === selected.name);
  const activeAgentCount = agentRecords.filter((agent) => ["WORKING", "REVIEWING"].includes(agent.status)).length;
  const agentsInRoom = (room: string) => agentCards.filter((agent, index) => getAgentRoom(agent, index) === room);
  const movingAgentNames = new Set(officeWalkers.map((walker) => walker.name));

  function finishOfficeWalk(id: string) {
    const timeout = officeWalkTimeoutsRef.current.get(id);
    if (timeout) window.clearTimeout(timeout);
    officeWalkTimeoutsRef.current.delete(id);
    setOfficeWalkers((current) => current.filter((walker) => walker.id !== id));
  }

  const activeProject = projects.find((project) => project.id === activeProjectId);
  const projectTasks = tasks.filter((task) => !activeProjectId || task.project?.id === activeProjectId);
  const filteredProjectTasks = taskPageData;
  const activeProjectReport = activeProjectId ? reportData?.projects.find((project) => project.id === activeProjectId) : null;
  const projectTaskTotal = activeProjectReport?.total ?? (!activeProjectId && reportData ? reportData.total : projectTasks.length);
  const pendingCount = activeProjectReport
    ? (activeProjectReport.byStatus.WAITING_APPROVAL ?? 0) + (activeProjectReport.byStatus.REVIEW ?? 0)
    : !activeProjectId && reportData
      ? (reportData.byStatus.WAITING_APPROVAL ?? 0) + (reportData.byStatus.REVIEW ?? 0)
      : projectTasks.filter((task) => ["WAITING_APPROVAL", "REVIEW"].includes(task.status)).length;
  const completedCount = activeProjectReport?.byStatus.COMPLETED
    ?? (!activeProjectId && reportData ? reportData.byStatus.COMPLETED : undefined)
    ?? projectTasks.filter((task) => task.status === "COMPLETED").length;
  const activeCount = activeProjectReport
    ? (activeProjectReport.byStatus.QUEUED ?? 0) + (activeProjectReport.byStatus.PLANNING ?? 0) + (activeProjectReport.byStatus.IN_PROGRESS ?? 0)
    : !activeProjectId && reportData
      ? (reportData.byStatus.QUEUED ?? 0) + (reportData.byStatus.PLANNING ?? 0) + (reportData.byStatus.IN_PROGRESS ?? 0)
      : projectTasks.filter((task) => ["QUEUED", "PLANNING", "IN_PROGRESS"].includes(task.status)).length;
  const todayLabel = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date()).toUpperCase();
  const pageDescriptions: Record<string, string> = {
    Dashboard: "Ringkasan workspace, pekerjaan, dan aktivitas terbaru.",
    Projects: "Daftar project yang dikelola dalam workspace Anda.",
    Tasks: "Pantau brief, rencana kerja, dan persetujuan tim AI.",
    Agents: "Pantau status dan pekerjaan aktif setiap anggota tim AI.",
    Deliverables: "Hasil pekerjaan yang sudah benar-benar dibuat oleh tim.",
    Reports: "Ringkasan progres berdasarkan status pekerjaan saat ini.",
    Settings: "Periksa koneksi lokal dan konfigurasi penyedia AI.",
  };

  async function refreshTasks() {
    const response = await fetch(`${API_URL}/tasks`);
    if (!response.ok) throw new Error("Daftar tugas tidak dapat dimuat.");
    setTasks(await response.json() as TaskRecord[]);
    setTaskPageRefresh((current) => current + 1);
    setTaskApiReady(true);
  }

  async function refreshReport() {
    setReportLoading(true);
    setReportError("");
    try {
      const response = await fetch(`${API_URL}/reports/summary${reportQuerySuffix(activeProjectId, reportFrom, reportTo)}`);
      if (!response.ok) throw new Error("Ringkasan laporan tidak dapat dimuat.");
      setReportData(await response.json() as ReportSummary);
    } catch (error) {
      setReportError(error instanceof Error ? error.message : "Gagal memuat laporan.");
    } finally {
      setReportLoading(false);
    }
  }

  async function refreshDeliverables() {
    const params = new URLSearchParams({ page: String(deliverablesPage), pageSize: "20" });
    if (activeProjectId) params.set("projectId", activeProjectId);
    setDeliverablesLoading(true);
    try {
      const response = await fetch(`${API_URL}/deliverables?${params.toString()}`);
      if (!response.ok) throw new Error("Daftar hasil pekerjaan tidak dapat dimuat.");
      const result = await response.json() as DeliverablesResponse;
      setDeliverables(result.data);
      setDeliverablesTotal(result.total);
      setDeliverablesPageCount(result.pageCount);
    } finally {
      setDeliverablesLoading(false);
    }
  }

  async function checkAiProvider() {
    setProviderCheckLoading(true);
    setProviderCheckError("");
    setProviderCheck(null);
    try {
      const response = await fetch(`${API_URL}/settings/ai/check`, { method: "POST" });
      if (!response.ok) throw new Error("Pemeriksaan provider belum dapat dilakukan.");
      setProviderCheck(await response.json() as ProviderCheckResult);
    } catch (error) {
      setProviderCheckError(error instanceof Error ? error.message : "Pemeriksaan provider gagal.");
    } finally {
      setProviderCheckLoading(false);
    }
  }

  async function saveAiSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProviderSaving(true);
    setProviderSaveMessage("");
    setProviderSaveError("");
    try {
      const response = await fetch(`${API_URL}/settings/ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: providerBaseUrl, model: providerModel, ...(providerApiKey.trim() ? { apiKey: providerApiKey.trim() } : {}) }),
      });
      const result = await response.json() as AISettingsRecord & { message?: string | string[] };
      if (!response.ok) throw new Error(Array.isArray(result.message) ? result.message.join(" ") : result.message || "Konfigurasi provider gagal disimpan.");
      setAiSettings(result);
      setProviderApiKey("");
      setProviderFormDirty(false);
      setProviderSaveMessage("Konfigurasi tersimpan lokal. Backend langsung memakai pengaturan baru.");
    } catch (error) {
      setProviderSaveError(error instanceof Error ? error.message : "Konfigurasi provider gagal disimpan.");
    } finally {
      setProviderSaving(false);
    }
  }

  async function decidePlan(taskId: string, approvalId: string, decision: "APPROVE" | "REJECT", action = "APPROVE_WORK_PLAN") {
    setTaskActionError("");
    let note: string | undefined;
    if (decision === "APPROVE" && action === "APPROVE_WORK_PLAN") {
      const task = tasks.find((item) => item.id === taskId);
      const review = getTechnicalReview(task?.events);
      const reviewFailed = task?.events?.some((event) => event.type === "PIKO_REVIEW_FAILED");
      const needsRiskConfirmation = reviewFailed || (review && (review.readiness !== "READY" || review.findings.some((finding) => finding.severity === "BLOCKER" || finding.severity === "MAJOR")));
      if (needsRiskConfirmation && !window.confirm("Piko menandai rencana ini perlu perhatian teknis. Apakah Anda sudah meninjau temuan dan tetap ingin menyetujui rencana?")) return;
    }
    if (decision === "REJECT") {
      const revision = window.prompt(action === "REVIEW_IMPLEMENTATION" ? "Perubahan apa yang perlu Kiki lakukan?" : "Apa yang perlu diubah pada rencana Momo?");
      if (revision === null) return;
      note = revision.trim();
      if (!note) { setTaskActionError("Tulis catatan revisi agar Momo tahu apa yang perlu diubah."); return; }
    }
    try {
      const response = await fetch(`${API_URL}/tasks/${taskId}/approvals/${approvalId}/decision`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision, ...(note ? { note } : {}) }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
        const message = Array.isArray(body?.message) ? body?.message.join(" ") : body?.message;
        throw new Error(message || "Keputusan belum dapat disimpan.");
      }
      await refreshTasks();
    } catch (error) { await refreshTasks().catch(() => undefined); setTaskActionError(error instanceof Error ? error.message : "Gagal menyimpan keputusan. Status tugas sudah dimuat ulang."); }
  }

  async function retryTask(taskId: string) {
    setTaskActionError("");
    try {
      const response = await fetch(`${API_URL}/tasks/${taskId}/retry`, { method: "POST" });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
        const message = Array.isArray(body?.message) ? body.message.join(" ") : body?.message;
        throw new Error(message || "Tugas belum dapat dikirim ulang. Pastikan API key dan Redis tersedia.");
      }
      await refreshTasks();
    } catch (error) { await refreshTasks().catch(() => undefined); setTaskActionError(error instanceof Error ? error.message : "Gagal mengirim ulang tugas."); }
  }

  async function cancelTask(taskId: string) {
    if (!window.confirm("Batalkan tugas ini? Panggilan AI aktif akan dihentikan bila memungkinkan. File yang sudah ditulis ke worktree terisolasi tetap tersimpan untuk ditinjau manual.")) return;
    setTaskActionError("");
    try {
      const response = await fetch(`${API_URL}/tasks/${taskId}/cancel`, { method: "POST" });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
        const message = Array.isArray(body?.message) ? body.message.join(" ") : body?.message;
        throw new Error(message || "Tugas belum dapat dibatalkan.");
      }
      await refreshTasks();
    } catch (error) { await refreshTasks().catch(() => undefined); setTaskActionError(error instanceof Error ? error.message : "Gagal membatalkan tugas."); }
  }

  function applyTaskBriefTemplate(template: (typeof taskBriefTemplates)[number]) {
    const hasExistingBrief = [brief, taskTitle, acceptanceCriteria, taskConstraints].some((value) => value.trim());
    if (hasExistingBrief && !window.confirm("Ganti cakupan, tujuan, kriteria, dan batasan dengan template ini? Judul singkat akan tetap dipakai.")) return;
    setTaskKind(template.kind);
    setTaskScope(template.scope);
    setBrief(template.objective);
    setAcceptanceCriteria(template.criteria);
    setTaskConstraints(template.constraints);
    setSubmitted(false);
    setSubmitError("");
  }

  function openDeliverableTask(item: DeliverableRecord) {
    setActiveProjectId(item.task.project.id);
    setTaskSearch(item.task.title);
    setTaskFilter("ALL");
    setTaskPage(1);
    setActiveNav("Tasks");
  }

  function openNotificationTask(task: TaskRecord) {
    setActiveProjectId(task.project?.id ?? "");
    setTaskSearch("");
    setTaskSearchId(task.id);
    setTaskFilter(task.status === "BLOCKED" ? "BLOCKED" : "WAITING");
    setTaskPage(1);
    setActiveNav("Tasks");
  }

  function openAllActionableTasks() {
    setTaskSearch("");
    setTaskSearchId("");
    setTaskFilter("ACTIONABLE");
    setTaskPage(1);
    setActiveNav("Tasks");
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (projectName.trim().length < 2 || creatingProject) return;
    if (!repositoryPath.trim()) { setProjectError("Masukkan path folder aplikasi."); return; }
    setCreatingProject(true);
    setProjectError("");
    try {
      const response = await fetch(`${API_URL}/projects`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: projectName.trim(), description: projectDescription.trim(), repositoryPath: repositoryPath.trim() }) });
      const created = await response.json() as ProjectRecord & { message?: string };
      if (!response.ok) throw new Error(created.message ?? "Project belum dapat dibuat.");
      setProjects((current) => [created, ...current.filter((project) => project.id !== created.id)]);
      setActiveProjectId(created.id);
      setProjectName("");
      setProjectDescription("");
      setRepositoryPath("");
      setProjectFormOpen(false);
    } catch (error) { setProjectError(error instanceof Error ? error.message : "Project belum dapat dibuat."); }
    finally { setCreatingProject(false); }
  }

  async function chooseRepositoryFolder() {
    setChoosingRepositoryFolder(true);
    setProjectError("");
    try {
      const response = await fetch(`${API_URL}/projects/pick-folder`);
      const result = await response.json() as { path?: string | null; message?: string };
      if (!response.ok) throw new Error(result.message ?? "Dialog pemilih folder belum dapat dibuka.");
      if (result.path) setRepositoryPath(result.path);
    } catch (error) {
      setProjectError(error instanceof Error ? error.message : "Folder belum dapat dipilih.");
    } finally {
      setChoosingRepositoryFolder(false);
    }
  }

  async function toggleProjectStatus(project: ProjectRecord) {
    const nextStatus = project.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    if (nextStatus === "PAUSED" && !window.confirm("Jeda project ini untuk mencegah brief baru? Tugas yang sudah berjalan tetap dilanjutkan.")) return;
    setProjectStatusUpdating(true);
    setProjectError("");
    try {
      const response = await fetch(`${API_URL}/projects/${project.id}/status`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: nextStatus }),
      });
      const updated = await response.json().catch(() => null) as (ProjectRecord & { message?: string }) | null;
      if (!response.ok || !updated) throw new Error(updated?.message ?? "Status project belum dapat diperbarui.");
      setProjects((current) => current.map((item) => item.id === updated.id ? updated : item));
      setRepositoryStatus(null);
    } catch (error) { setProjectError(error instanceof Error ? error.message : "Status project belum dapat diperbarui."); }
    finally { setProjectStatusUpdating(false); }
  }

  async function checkRepository() {
    if (!activeProjectId || checkingRepository) return;
    setCheckingRepository(true);
    setRepositoryStatus(null);
    try {
      const response = await fetch(`${API_URL}/projects/${activeProjectId}/repository-status`);
      const result = await response.json() as RepositoryStatus & { message?: string };
      if (!response.ok) throw new Error(result.message ?? "Status repo belum dapat diperiksa.");
      setRepositoryStatus({ projectId: activeProjectId, data: result });
    } catch (error) {
      setProjectError(error instanceof Error ? error.message : "Status repo belum dapat diperiksa.");
    } finally { setCheckingRepository(false); }
  }

  return (
    <div className={`app-shell${reduceAnimations ? " reduce-motion" : ""}`}>
      <aside className="sidebar">
        <a className="brand" href="#home"><span className="brand-mark">🐾</span><span>Mad Virtual<span className="brand-light"> Intellegent</span><small>AI PROJECT STUDIO</small></span></a>
        <button className="workspace-select"><span className="workspace-avatar">AD</span><span><b>Ahmad&apos;s Workspace</b><small>Personal workspace</small></span><span className="chevron">⌄</span></button>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="nav-list" aria-label="Menu utama">
          {nav.map(([icon, label]) => <button key={label} onClick={() => setActiveNav(label)} className={`nav-item${activeNav === label ? " active" : ""}`}><span className="nav-icon">{icon}</span>{label}{label === "Tasks" && <span className="nav-count">{tasks.length}</span>}</button>)}
        </nav>
        <div className="sidebar-bottom"><div className="nav-caption">PROJECT</div><div className="sidebar-projects"><button className={!activeProjectId ? "project-link project-link-active" : "project-link"} onClick={() => { setActiveProjectId(""); setRepositoryStatus(null); setProjectFormOpen(false); }}><span className="project-dot mint" />Semua project</button>{projects.map((project, index) => <button key={project.id} className={`project-link${activeProjectId === project.id ? " project-link-active" : ""}`} onClick={() => { setActiveProjectId(project.id); setRepositoryStatus(null); }}><span className={`project-dot${index % 2 ? " mint" : ""}`} />{project.name}</button>)}</div><button className="add-project" onClick={() => { setProjectFormOpen(true); setActiveNav("Projects"); setProjectError(""); }}>＋ Buat project</button><div className="profile"><div className="profile-avatar">AD</div><div><b>Ahmad Daffa</b><small>Owner</small></div><span className="profile-more">···</span></div></div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div className="breadcrumbs">Workspace <span>/</span> {activeProject?.name ?? "Semua project"} <span>/</span> <b>{activeNav}</b></div><div className="top-actions"><span className="connection"><i /> API {taskApiReady ? "tersambung" : "belum tersambung"}</span><NotificationCenter tasks={notificationTasks} total={notificationTotal} projectId={activeProjectId} onOpenTask={openNotificationTask} onViewAll={openAllActionableTasks} /><div className="top-avatar">AD</div></div></header>
        <div className={`page-content${activeNav === "Virtual Office" ? "" : " page-content-other"}`}>
          {activeNav !== "Virtual Office" && <section className="workspace-view">
            <div className="page-heading"><div><div className="eyebrow">MAD VIRTUAL INTELLEGENT <span>·</span> WORKSPACE</div><h1>{activeNav}</h1><p>{pageDescriptions[activeNav] ?? "Pantau workspace Anda."}</p></div><div className="heading-actions">{activeNav === "Tasks" && <button className="button button-primary" onClick={() => { setActiveNav("Virtual Office"); window.setTimeout(() => document.getElementById("task-input")?.focus(), 0); }}>＋ Tugas baru</button>}{activeNav === "Settings" && <button type="button" className="button button-secondary" onClick={() => setSettingsRefresh((current) => current + 1)} disabled={settingsLoading}>{settingsLoading ? "Memeriksa…" : "↻ Periksa layanan"}</button>}</div></div>
            {activeNav === "Dashboard" && <><section className="summary-row"><div className="summary-card"><span className="summary-icon violet">▣</span><div><small>PROJECT AKTIF</small><strong>{projects.filter((project) => project.status === "ACTIVE").length}</strong></div><span className="summary-foot">di workspace</span></div><div className="summary-card"><span className="summary-icon green">✓</span><div><small>TUGAS SELESAI</small><strong>{completedCount}</strong></div><span className="summary-foot">siap dilaporkan</span></div><div className="summary-card"><span className="summary-icon yellow">↻</span><div><small>SEDANG BERJALAN</small><strong>{activeCount}</strong></div><span className="summary-foot">dalam antrean/planning</span></div><div className="summary-card"><span className="summary-icon coral">◷</span><div><small>MENUNGGU REVIEW</small><strong>{pendingCount}</strong></div><span className="summary-foot review-foot">perlu keputusan Anda</span></div></section><section className="workspace-card"><div className="recent-heading"><div><h2>Project terbaru</h2><p>{projects.filter((project) => project.status === "ACTIVE").length} aktif · {projects.filter((project) => project.status === "PAUSED").length} dijeda</p></div><button onClick={() => setActiveNav("Projects")}>Lihat semua →</button></div><div className="workspace-grid">{projects.slice(0, 4).map((project) => <button className="workspace-tile" key={project.id} onClick={() => { setActiveProjectId(project.id); setActiveNav("Virtual Office"); }}><span className="workspace-tile-icon">▣</span><b>{project.name}</b><small>{project._count.tasks} tugas · {project.status.toLowerCase()}</small></button>)}{projects.length === 0 && <p className="empty-tasks">Belum ada project.</p>}</div></section><section className="workspace-card"><div className="recent-heading"><div><h2>Tugas terbaru</h2><p>Brief yang baru masuk</p></div><button onClick={() => setActiveNav("Tasks")}>Buka daftar →</button></div><TaskList tasks={projectTasks.slice(0, 5)} onOpen={() => setActiveNav("Tasks")} onNavigate={(page) => setActiveNav(page)} onRetry={(taskId) => { void retryTask(taskId); }} onCancel={(taskId) => { void cancelTask(taskId); }} onDecision={(taskId, approvalId, decision, action) => { void decidePlan(taskId, approvalId, decision, action); }} /></section></>}
            {activeNav === "Projects" && <><section className="workspace-card"><div className="recent-heading"><div><h2>Semua project</h2><p>{projects.filter((project) => project.status === "ACTIVE").length} aktif · {projects.filter((project) => project.status === "PAUSED").length} dijeda · pilih project untuk melihat atau mengelolanya</p></div><div className="project-heading-actions"><button className="button button-secondary" onClick={() => { setActiveProjectId(""); setRepositoryStatus(null); setProjectFormOpen(false); }}>Pilih semua project</button><button className="button button-secondary" onClick={() => { if (!activeProject) return; void toggleProjectStatus(activeProject); }} disabled={!activeProject || projectStatusUpdating}>{projectStatusUpdating ? "Menyimpan…" : activeProject?.status === "ACTIVE" ? "Jeda project aktif" : "Aktifkan project"}</button><button className="button button-secondary" onClick={() => { if (!activeProject) return; setProjectName(activeProject.name); setProjectDescription(activeProject.description ?? ""); setRepositoryPath(activeProject.repositoryPath ?? ""); setProjectError(""); setProjectFormOpen(true); }} disabled={!activeProject}>Atur path project</button><button className="button button-secondary" onClick={() => void checkRepository()} disabled={!activeProjectId || checkingRepository}>{checkingRepository ? "Memeriksa…" : "Periksa repo aktif"}</button><button className="button button-primary" onClick={() => { if (projectFormOpen) { setProjectFormOpen(false); return; } setProjectName(""); setProjectDescription(""); setRepositoryPath(""); setProjectError(""); setProjectFormOpen(true); }}>＋ Tambah project</button></div></div>{projectError && <p className="task-action-error" role="alert">{projectError}</p>}{repositoryStatus?.projectId === activeProjectId && <div className={`repo-status${repositoryStatus.data.readyForWorktree ? " repo-status-ready" : " repo-status-blocked"}`}><div><b>{repositoryStatus.data.readyForWorktree ? "Repo siap untuk worktree terisolasi" : "Pemeriksaan repo"}</b><small>{repositoryStatus.data.branch ? `Branch ${repositoryStatus.data.branch}` : "Branch belum terbaca"}{repositoryStatus.data.hasCommit ? " · commit dasar tersedia" : " · belum ada commit dasar"}{repositoryStatus.data.workingTreeClean ? " · working tree bersih" : ` · ${repositoryStatus.data.changedFileCount ?? 0} perubahan, ${repositoryStatus.data.untrackedFileCount ?? 0} belum dilacak`}</small></div>{repositoryStatus.data.blockers.map((blocker) => <p key={blocker}>{blocker}</p>)}{repositoryStatus.data.warnings.map((warning) => <p className="repo-warning" key={warning}>{warning}</p>)}{repositoryStatus.data.remoteUrl && <small>Origin: {repositoryStatus.data.remoteUrl}</small>}</div>}{projectFormOpen && <form className="project-form" onSubmit={(event) => { void createProject(event); }}><label>Nama project<input required minLength={2} maxLength={80} value={projectName} onChange={(event) => setProjectName(event.target.value)} placeholder="Contoh: Aplikasi inventori"/></label><label>Deskripsi <span>(opsional)</span><textarea maxLength={500} value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} placeholder="Tujuan atau konteks project"/></label><label>Path folder aplikasi <span>(wajib; folder root repository Git)</span><span className="folder-path-control"><input required maxLength={500} value={repositoryPath} onChange={(event) => setRepositoryPath(event.target.value)} placeholder="D:/Projects/my-application"/><button type="button" className="button button-secondary" onClick={() => { void chooseRepositoryFolder(); }} disabled={choosingRepositoryFolder}>{choosingRepositoryFolder ? "Membuka…" : "Pilih folder…"}</button></span><small>Pilih folder dari dialog atau masukkan path lengkap. Pilih root repository Git.</small></label>{projectError && <p className="task-action-error" role="alert">{projectError}</p>}<div className="project-form-actions"><button type="button" className="button button-secondary" onClick={() => setProjectFormOpen(false)}>Batal</button><button type="submit" className="button button-primary" disabled={creatingProject}>{creatingProject ? "Menyimpan…" : projects.some((project) => project.name === projectName.trim()) ? "Simpan path project" : "Simpan project"}</button></div></form>}<div className="workspace-grid">{projects.map((project) => <button className={`workspace-tile${activeProjectId === project.id ? " workspace-tile-selected" : ""}`} key={project.id} onClick={() => { setActiveProjectId(project.id); setRepositoryStatus(null); setProjectFormOpen(false); }}><span className="workspace-tile-icon">▣</span><b>{project.name}</b><small>{project._count.tasks} tugas · {project.status.toLowerCase()}</small><small>{project.repositoryPath ? "📁 Folder aplikasi terhubung" : "Path aplikasi belum diisi"}</small>{project.repositoryPath && <small className="repo-reference">{project.repositoryPath}</small>}</button>)}{projects.length === 0 && <p className="empty-tasks">Belum ada project.</p>}</div></section></>}
            {activeNav === "Tasks" && <section className="workspace-card"><div className="recent-heading"><div><h2>{activeProject ? `Tugas · ${activeProject.name}` : "Semua tugas · workspace"}</h2><p>{taskPageTotal} hasil · halaman {taskPage} dari {Math.max(1, taskPageCount)}</p></div><button onClick={() => { refreshTasks().catch(() => setTaskApiReady(false)); }}>↻ Segarkan</button></div><div className="task-filters"><input type="search" aria-label="Cari tugas" placeholder="Cari judul atau isi brief…" value={taskSearch} onChange={(event) => { setTaskSearchId(""); setTaskSearch(event.target.value); setTaskPage(1); }}/><select aria-label="Filter status tugas" value={taskFilter} onChange={(event) => { setTaskSearchId(""); setTaskFilter(event.target.value); setTaskPage(1); }}><option value="ALL">Semua status</option><option value="ACTIVE">Aktif</option><option value="ACTIONABLE">Perlu tindakan</option><option value="WAITING">Menunggu keputusan</option><option value="COMPLETED">Selesai</option><option value="BLOCKED">Terblokir</option><option value="CANCELLED">Dibatalkan</option></select></div>{taskPageError && <p className="task-action-error" role="alert">{taskPageError}</p>}{taskActionError && <p className="task-action-error" role="alert">{taskActionError}</p>}{taskPageLoading && <p className="empty-tasks">Memuat tugas…</p>}<TaskList tasks={filteredProjectTasks} emptyMessage={taskSearch.trim() || taskFilter !== "ALL" ? "Tidak ada tugas yang cocok dengan pencarian atau filter." : activeProject ? "Belum ada tugas di project ini." : "Belum ada tugas di workspace."} onOpen={() => setActiveNav("Virtual Office")} onNavigate={(page) => setActiveNav(page)} onRetry={(taskId) => { void retryTask(taskId); }} onCancel={(taskId) => { void cancelTask(taskId); }} onDecision={(taskId, approvalId, decision, action) => { void decidePlan(taskId, approvalId, decision, action); }} /><div className="task-pagination"><button type="button" className="button button-secondary" disabled={taskPage <= 1 || taskPageLoading} onClick={() => setTaskPage((page) => Math.max(1, page - 1))}>← Sebelumnya</button><span>Halaman {taskPage} / {Math.max(1, taskPageCount)}</span><button type="button" className="button button-secondary" disabled={taskPageCount === 0 || taskPage >= taskPageCount || taskPageLoading} onClick={() => setTaskPage((page) => page + 1)}>Berikutnya →</button></div></section>}
            {activeNav === "Agents" && <><section className="workspace-grid agent-directory">{agentCards.map((agent) => <button type="button" className={`workspace-tile agent-tile${selectedAgentName === agent.name ? " workspace-tile-selected" : ""}`} key={agent.name} onClick={() => setSelectedAgentName(agent.name)}><Cat agent={agent}/><b>{agent.name}</b><small>{agent.role}</small><span className={`status-pill${agent.backendStatus === "WAITING" ? " status-pill-waiting" : ""}`}><i/> {agent.status}</span><p>{agent.activity}</p></button>)}</section><section className="workspace-card agent-profile"><div className="selected-agent"><Cat agent={selected}/><div><b>{selected.name}</b><small>{selected.role}</small><span className={`status-pill${selected.backendStatus === "WAITING" ? " status-pill-waiting" : ""}`}><i/> {selected.status}</span></div></div><div className="current-task"><small>{selectedAgentRecord?.currentTask ? "TUGAS AKTIF" : "AKTIVITAS"}</small><b>{selectedAgentRecord?.currentTask?.title ?? selected.activity}</b><div className="task-meta"><span>{selectedAgentRecord?.currentTask?.project.name ?? selected.currentProject ?? "Tidak sedang menangani project"}</span>{selectedAgentRecord?.currentTask && <><span>·</span><span>{taskStatusLabel(selectedAgentRecord.currentTask.status)}</span></>}</div></div><button type="button" className="button button-secondary" onClick={() => setActiveNav("Tasks")}>Lihat riwayat tugas →</button></section></>}
            {activeNav === "Deliverables" && <section className="workspace-card"><div className="recent-heading"><div><h2>Hasil pekerjaan · {activeProject?.name ?? "Semua project"}</h2><p>{deliverablesTotal} hasil · halaman {deliverablesPage} dari {Math.max(1, deliverablesPageCount)}</p></div><button type="button" onClick={() => { void refreshDeliverables().catch((error) => setTaskActionError(error instanceof Error ? error.message : "Gagal memuat hasil.")); }}>↻ Segarkan</button></div>{deliverablesLoading && <p className="empty-tasks">Memuat hasil…</p>}{taskActionError && <p className="task-action-error" role="alert">{taskActionError}</p>}{deliverables.filter((item) => !activeProjectId || item.task.project.id === activeProjectId).length ? <div className="deliverable-list">{deliverables.filter((item) => !activeProjectId || item.task.project.id === activeProjectId).map((item) => <article className="deliverable-item" key={item.id}><div className="deliverable-heading"><span>▤ {item.kind === "GIT_WORKTREE" ? "Branch kerja" : item.kind}</span><small>{new Date(item.createdAt).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small></div><h3>{item.task.title}</h3><p>{item.task.project.name} · {taskStatusLabel(item.task.status)}</p><code>{item.name}</code>{item.uri && <small className="deliverable-path">Workspace: {item.uri}</small>}<button type="button" className="button button-secondary" onClick={() => openDeliverableTask(item)}>Buka hasil dan diff di Tasks</button></article>)}</div> : <div className="empty-workspace"><span>▤</span><b>Belum ada hasil kerja</b><p>Setujui rencana tugas agar Kiki membuat branch kerja yang bisa ditinjau di sini.</p><button className="button button-secondary" onClick={() => setActiveNav("Tasks")}>Lihat tugas</button></div>}<div className="task-pagination"><button type="button" className="button button-secondary" disabled={deliverablesPage <= 1 || deliverablesLoading} onClick={() => setDeliverablesPage((page) => Math.max(1, page - 1))}>← Sebelumnya</button><span>Halaman {deliverablesPage} / {Math.max(1, deliverablesPageCount)}</span><button type="button" className="button button-secondary" disabled={!deliverablesPageCount || deliverablesPage >= deliverablesPageCount || deliverablesLoading} onClick={() => setDeliverablesPage((page) => page + 1)}>Berikutnya →</button></div></section>}

            {activeNav === "Settings" && <><section className="settings-grid"><article className="settings-card"><div className="settings-card-heading"><span className="summary-icon violet">⌘</span><div><h2>API lokal</h2><p>Backend untuk project, tugas, dan status agent.</p></div></div><div className="settings-line"><span>Status koneksi</span><b className={settingsApiReady ? "settings-ok" : "settings-off"}>{settingsLoading ? "Memeriksa…" : !settingsApiReady ? "Tidak tersambung" : healthData?.status === "degraded" ? "Sebagian layanan bermasalah" : "Tersambung"}</b></div><div className="settings-line"><span>Database</span><b className={healthData?.dependencies.database === "ok" ? "settings-ok" : "settings-off"}>{!healthData ? "Belum diketahui" : healthData.dependencies.database === "ok" ? "Siap" : "Tidak tersedia"}</b></div><div className="settings-line"><span>Antrean Redis</span><b className={healthData?.dependencies.redis === "ok" ? "settings-ok" : "settings-off"}>{!healthData ? "Belum diketahui" : healthData.dependencies.redis === "ok" ? "Siap" : "Tidak tersedia"}</b></div><div className="settings-line"><span>Alamat API</span><code>{API_URL}</code></div><div className="settings-line"><span>Mode akses</span><b>Lokal pada komputer ini</b></div></article><article className="settings-card"><div className="settings-card-heading"><span className="summary-icon green">✦</span><div><h2>Penyedia AI</h2><p>Dipakai untuk analisis brief dan pengerjaan tugas.</p></div></div>{settingsError && <p className="task-action-error" role="alert">{settingsError}</p>}{aiSettings ? <><div className="settings-line"><span>Status API key</span><b className={aiSettings.providerConfigured ? "settings-ok" : "settings-off"}>{aiSettings.providerConfigured ? "Tersedia di backend" : "Belum dikonfigurasi"}</b></div><div className="settings-line"><span>Nama variabel</span><code>{aiSettings.keyName}</code></div><div className="settings-line"><span>Model perencanaan</span><code>{aiSettings.planning.model}</code></div><div className="settings-line"><span>Endpoint perencanaan</span><code>{aiSettings.planning.baseUrl}</code></div><div className="settings-line"><span>Model implementasi</span><code>{aiSettings.implementation.model}</code></div><div className="settings-line"><span>Endpoint implementasi</span><code>{aiSettings.implementation.baseUrl}</code></div><small className="settings-privacy">Key tidak ditampilkan ulang. Masukkan key baru yang sudah dirotasi bila key sebelumnya pernah dibagikan.</small><form className="ai-provider-form" onSubmit={(event) => { void saveAiSettings(event); }}><label>Endpoint provider<input required type="url" value={providerBaseUrl} onChange={(event) => { setProviderBaseUrl(event.target.value); setProviderFormDirty(true); }} placeholder="http://localhost:20128/v1" /></label><label>Model<input required maxLength={120} value={providerModel} onChange={(event) => { setProviderModel(event.target.value); setProviderFormDirty(true); }} placeholder="deepseek" /></label><label>API key {aiSettings.providerConfigured ? <span>(kosongkan untuk mempertahankan key tersimpan)</span> : <span>(wajib)</span>}<input type="password" autoComplete="new-password" maxLength={512} required={!aiSettings.providerConfigured} value={providerApiKey} onChange={(event) => setProviderApiKey(event.target.value)} placeholder={aiSettings.providerConfigured ? "Key tersimpan · tidak ditampilkan" : "Tempel key provider di sini"} /></label><button type="submit" className="button button-primary" disabled={providerSaving}>{providerSaving ? "Menyimpan…" : "Simpan konfigurasi AI"}</button></form>{providerSaveMessage && <p className="settings-save-success" role="status">{providerSaveMessage}</p>}{providerSaveError && <p className="task-action-error" role="alert">{providerSaveError}</p>}<button type="button" className="button button-secondary provider-check-button" onClick={() => { void checkAiProvider(); }} disabled={providerCheckLoading}>{providerCheckLoading ? "Menguji koneksi…" : "Uji koneksi provider AI"}</button><small className="settings-privacy">Mengirim satu permintaan kecil dengan konfigurasi bersama untuk perencanaan dan implementasi. Provider dapat mengenakan biaya/token.</small>{providerCheckError && <p className="task-action-error" role="alert">{providerCheckError}</p>}{providerCheck && <div className="provider-check-result"><b>Hasil · {new Date(providerCheck.checkedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</b>{([ ["Perencanaan", providerCheck.planning], ["Implementasi", providerCheck.implementation] ] as const).map(([label, result]) => <div className="provider-check-row" key={label}><span>{label} · {result.model ?? "model"}</span><b className={`provider-${result.status}`}>{result.status === "ok" ? "Tersambung" : result.status === "error" ? `HTTP ${result.httpStatus}` : result.status === "not_configured" ? "API key belum diisi" : "Tidak terjangkau"}</b></div>)}</div>}</> : <p className="empty-tasks">{settingsLoading ? "Memeriksa konfigurasi…" : "Informasi konfigurasi belum tersedia."}</p>}</article></section><section className="workspace-card"><h2>Keamanan konfigurasi</h2><p className="report-note">Key dikirim hanya ke API lokal yang terikat ke loopback dan disimpan di backend/.env. Jangan bagikan key melalui chat atau commit file .env ke Git.</p><small className="settings-privacy">Endpoint pengaturan menolak request dari host lain. Gunakan key baru jika key sebelumnya sempat dibagikan.</small></section><section className="workspace-card motion-settings"><h2>Preferensi gerak</h2><label className="motion-toggle"><input type="checkbox" checked={reduceAnimations} onChange={(event) => setReduceAnimations(event.target.checked)} aria-describedby="motion-preference-help"/><span>Kurangi animasi agent dan perpindahan ruang</span></label><small id="motion-preference-help" className="settings-privacy">Pilihan disimpan di browser ini. Pengaturan reduced motion dari sistem operasi tetap dihormati.</small></section></>}
            {activeNav === "Reports" && <><div className="recent-heading report-heading"><div><h2>Report · {activeProject?.name ?? "Semua project"}</h2><p>{activeProject ? `Rekap task yang dibuat pada rentang terpilih dan pemakaian AI-nya untuk project ${activeProject.name}.` : "Rekap task yang dibuat pada rentang terpilih di semua project."}</p></div><div className="report-actions"><label className="report-date-filter">Dari<input type="date" value={reportFrom} max={reportTo || undefined} onChange={(event) => setReportFrom(event.target.value)} /></label><label className="report-date-filter">Sampai<input type="date" value={reportTo} min={reportFrom || undefined} onChange={(event) => setReportTo(event.target.value)} /></label><a className="button button-secondary" href={`${API_URL}/reports/tasks.csv${reportQuerySuffix(activeProjectId, reportFrom, reportTo)}`}>Unduh CSV ↓</a><button type="button" onClick={() => { void refreshReport(); }} disabled={reportLoading}>{reportLoading ? "Memuat…" : "↻ Segarkan"}</button></div></div>{reportError && <p className="task-action-error" role="alert">{reportError}</p>}{reportLoading && !reportData && <p className="empty-tasks">Memuat ringkasan laporan…</p>}{reportData && <><section className="summary-row"><div className="summary-card"><span className="summary-icon violet">☷</span><div><small>TOTAL TUGAS</small><strong>{reportData.total}</strong></div><span className="summary-foot">{activeProject ? "project aktif" : "seluruh workspace"}</span></div><div className="summary-card"><span className="summary-icon green">✓</span><div><small>SELESAI</small><strong>{reportData.byStatus.COMPLETED ?? 0}</strong></div></div><div className="summary-card"><span className="summary-icon yellow">↻</span><div><small>AKTIF</small><strong>{(reportData.byStatus.QUEUED ?? 0) + (reportData.byStatus.PLANNING ?? 0) + (reportData.byStatus.IN_PROGRESS ?? 0)}</strong></div></div><div className="summary-card"><span className="summary-icon coral">◷</span><div><small>MENUNGGU REVIEW</small><strong>{(reportData.byStatus.WAITING_APPROVAL ?? 0) + (reportData.byStatus.REVIEW ?? 0)}</strong></div></div></section><AIUsageCard usage={reportData.aiUsage} /><section className="workspace-card"><h2>Status pekerjaan</h2><p className="report-note">Jumlah task dihitung berdasarkan tanggal dibuat sesuai filter periode, bukan hanya daftar task terbaru.</p>{Object.entries(reportData.byStatus).filter(([, count]) => count > 0).map(([status, count]) => <div className="report-row" key={status}><span>{reportStatusName(status)}</span><b>{count}</b><div className="progress-track"><span style={{ width: `${reportData.total ? Math.min(100, count / reportData.total * 100) : 0}%` }}/></div></div>)}</section><section className="workspace-card"><h2>Ringkasan per project</h2>{reportData.projects.length ? reportData.projects.map((project) => <div className="report-row report-project-row" key={project.id}><span><b>{project.name}</b><small>{project.status.toLowerCase()} · {project.byStatus.COMPLETED ?? 0} selesai · {project.byStatus.BLOCKED ?? 0} terblokir{project.aiUsage?.calls ? ` · ${formatTokens(project.aiUsage.totalTokens)} token AI` : ""}</small></span><b>{project.total}</b><div className="progress-track"><span style={{ width: `${project.total ? Math.min(100, (project.byStatus.COMPLETED ?? 0) / project.total * 100) : 0}%` }}/></div></div>) : <p className="empty-tasks">Belum ada project dalam workspace.</p>}<small className="report-generated">Diperbarui {new Date(reportData.generatedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</small></section></>}{!reportData && !reportLoading && !reportError && <p className="empty-tasks">Belum ada data laporan.</p>}</>}
          </section>}
          <div className="page-heading"><div><div className="eyebrow">{todayLabel} <span>·</span> {activeProject?.name ?? "WORKSPACE"}</div><h1>Virtual Office</h1><p>Pantau tim AI dan progres project Anda dalam satu tempat.</p></div><div className="heading-actions"><button className="button button-secondary" onClick={() => setActiveNav("Projects")}>⌑ Pilih project</button><button className="button button-primary" onClick={() => document.getElementById("task-input")?.focus()}>＋ Tugas baru</button></div></div>

                    <section className="summary-row" aria-label={activeProject ? "Ringkasan project" : "Ringkasan workspace"}><div className="summary-card"><span className="summary-icon violet">▧</span><div><small>{activeProject ? "PROGRESS PROJECT" : "PROGRESS WORKSPACE"}</small><strong>{projectTaskTotal ? Math.round(completedCount / projectTaskTotal * 100) : 0}%</strong><div className="progress-track"><span style={{ width: `${projectTaskTotal ? Math.round(completedCount / projectTaskTotal * 100) : 0}%` }} /></div></div><span className="summary-foot">berdasarkan status tugas</span></div><div className="summary-card"><span className="summary-icon green">✓</span><div><small>TUGAS SELESAI</small><strong>{completedCount} <em>/ {projectTaskTotal}</em></strong></div><span className="summary-foot">tercatat di {activeProject ? "project" : "workspace"}</span></div><div className="summary-card"><span className="summary-icon yellow">♙</span><div><small>AGEN AKTIF</small><strong>{activeAgentCount} <em>/ {agentCards.length}</em></strong></div><span className="summary-foot"><i className="live-dot" /> Tim terdaftar</span></div><div className="summary-card"><span className="summary-icon coral">◷</span><div><small>MENUNGGU REVIEW</small><strong>{pendingCount}</strong></div><span className="summary-foot review-foot">Perlu perhatian Anda</span></div></section>

          <div className="section-heading"><div><h2>Cozy Creative Hub</h2><p>Denah kantor · Pilih agen untuk melihat aktivitasnya</p></div><div className="floor-legend"><span><i className="legend-working" /> Bekerja</span><span><i className="legend-idle" /> Siap</span><div className="zoom-controls"><button type="button" aria-label="Perkecil denah" disabled={floorZoom <= 80} onClick={() => setFloorZoom((zoom) => Math.max(80, zoom - 10))}>−</button><span>{floorZoom}%</span><button type="button" aria-label="Perbesar denah" disabled={floorZoom >= 120} onClick={() => setFloorZoom((zoom) => Math.min(120, zoom + 10))}>＋</button></div></div></div>

          <div className="office-layout">
            <section ref={floorplanRef} className="floorplan" aria-label={`Denah 2D virtual office, zoom ${floorZoom} persen`} style={{ zoom: floorZoom / 100 }}>
              <div className="room meeting-room"><div className="room-label"><span>MEETING ROOM</span><small>{agentsInRoom("meeting").length} di ruang meeting</small></div><div className="meeting-screen"><b>SPRINT PLANNING</b><span>▂ ▅ ▃ ▇ ▄</span></div><div className="meeting-table"><span className="chair c1"/><span className="chair c2"/><span className="chair c3"/><span className="chair c4"/><span className="table-note">AGENDA · SPRINT 08</span></div>{agentsInRoom("meeting").map((agent, index) => <RoomAgent key={agent.name} agent={agent} index={index} onSelect={setSelectedAgentName} walking={movingAgentNames.has(agent.name)}/>)}</div>
              <div className="room kitchen-room"><div className="room-label"><span>KITCHEN &amp; LOUNGE</span><small>{agentsInRoom("lounge").length} sedang istirahat</small></div><div className="kitchen-counter"><span>☕</span><span>◉</span><span>▤</span><span>◌</span></div><div className="lounge-sofa"><i/><i/><i/></div><div className="coffee-table">☕<br/><small>COFFEE</small></div><span className="plant plant-kitchen">♣</span>{agentsInRoom("lounge").map((agent, index) => <RoomAgent key={agent.name} agent={agent} index={index} onSelect={setSelectedAgentName} walking={movingAgentNames.has(agent.name)}/>)}</div>
              <div className="room restroom-room"><div className="room-label"><span>RESTROOMS</span></div><div className="stall"><b>♟</b><small>01</small></div><div className="stall"><b>♙</b><small>02</small></div></div>
              <div className="room work-room"><div className="room-label"><span>OPEN WORK AREA</span><small>{agentsInRoom("work").length} di workstation</small></div><div className="desk-grid">
                {agentsInRoom("work").map((agent, index) => <button type="button" data-office-agent={agent.name} className={`work-desk desk-${index + 1}${movingAgentNames.has(agent.name) ? " work-desk-agent-moving" : ""}${agent.selected ? " work-desk-selected" : ""}`} key={agent.name} onClick={() => setSelectedAgentName(agent.name)} aria-label={`${agent.name}, ${agent.status}. ${agent.activity}${agent.selected ? ". Dipilih" : ". Pilih agent"}`} aria-pressed={agent.selected}><span className="monitor">{index % 2 === 0 ? "▥" : "⌘"}</span><span className="keyboard"/><Cat agent={agent}/><b className="desk-agent-name">{agent.name}</b></button>)}
                </div><span className="plant plant-work">♣</span><span className="plant plant-work-2">♣</span></div>
              <div className="room game-room"><div className="room-label"><span>GAME ROOM</span><small>{agentsInRoom("game").length} di game room</small></div><div className="arcade arcade-one"><small>ARCADE</small><b>✦</b><i>● ●</i></div><div className="arcade arcade-two"><small>ARCADE</small><b>♫</b><i>● ●</i></div><div className="beanbag bean-one"/><div className="beanbag bean-two"/><div className="game-tv"/>{agentsInRoom("game").map((agent, index) => <RoomAgent key={agent.name} agent={agent} index={index} onSelect={setSelectedAgentName} walking={movingAgentNames.has(agent.name)}/>)}</div>
              <div className="room studio-room"><div className="room-label"><span>CREATIVE STUDIO</span><small>{agentsInRoom("studio").length ? "Mochi sedang berkarya" : "Studio siap digunakan"}</small></div><div className="design-board"><span>◉</span><span>▧</span><span>▤</span></div><div className="studio-table"/>{agentsInRoom("studio").map((agent, index) => <RoomAgent key={agent.name} agent={agent} index={index} onSelect={setSelectedAgentName} walking={movingAgentNames.has(agent.name)}/>)}</div>
              <div className="hallway"><span>HALLWAY</span><i>↔</i><b>· · · · · · · · · · ·</b></div>
              <div className="room gym-room"><div className="room-label"><span>GYM</span></div><div className="treadmill">◉━━━━</div><div className="weights">●━●</div></div>
              <div className="room qa-room"><div className="room-label"><span>QA LAB</span><small>{agentsInRoom("qa").length ? "Chiko sedang review" : "Test bench"}</small></div><div className="test-screen">✓　×　!</div><span className="lab-tools">⌕　⚙　▤</span>{agentsInRoom("qa").map((agent, index) => <RoomAgent key={agent.name} agent={agent} index={index} onSelect={setSelectedAgentName} walking={movingAgentNames.has(agent.name)}/>)}</div>
              <div className="room ops-room"><div className="room-label"><span>OPS ROOM</span><small>{agentsInRoom("ops").length ? "Neko memantau" : "Siaga"}</small></div><div className="server-rack"><i/><i/><i/></div><div className="server-rack"><i/><i/><i/></div>{agentsInRoom("ops").map((agent, index) => <RoomAgent key={agent.name} agent={agent} index={index} centered onSelect={setSelectedAgentName} walking={movingAgentNames.has(agent.name)}/>)}</div>
              <div className="room focus-room"><div className="room-label"><span>FOCUS ROOM</span><small>{agentsInRoom("focus").length ? "Quiet zone sedang dipakai" : "Quiet zone"}</small></div><div className="focus-lamp">◉</div><div className="focus-chair"/><div className="focus-desk"/>{agentsInRoom("focus").map((agent, index) => <RoomAgent key={agent.name} agent={agent} index={index} onSelect={setSelectedAgentName} walking={movingAgentNames.has(agent.name)}/>)}</div>
            </section>
            {officeWalkers.length > 0 && <div className="office-walkers" aria-hidden="true">{officeWalkers.map((walker) => <div className="office-walker" key={walker.id} style={{ left: walker.left, top: walker.top, "--hall-start-x": `${walker.hallStartX}px`, "--hall-start-y": `${walker.hallStartY}px`, "--hall-end-x": `${walker.hallEndX}px`, "--hall-end-y": `${walker.hallEndY}px`, "--walk-end-x": `${walker.endX}px`, "--walk-end-y": `${walker.endY}px` } as CSSProperties} onAnimationEnd={() => finishOfficeWalk(walker.id)}><span className={`cat cat-${walker.color} cat-small`}><span>{walker.cat}</span></span><small>{walker.name}</small></div>)}</div>}

            <aside className="agent-panel"><div className="panel-title"><div><h3>Agent aktif</h3><p>{activeAgentCount} dari {agentCards.length} agent aktif</p></div></div><div className="selected-agent"><Cat agent={selected}/><div><b>{selected.name}</b><small>{selected.role}</small><span className={`status-pill${selected.backendStatus === "WAITING" ? " status-pill-waiting" : ""}`}><i/> {selected.status}</span><small className="agent-room-location" aria-live="polite">⌖ {selectedRoomLabel}</small></div></div><div className="current-task"><small>{selected.backendStatus === "WAITING" ? "MENUNGGU KEPUTUSAN" : "SEDANG DIKERJAKAN"}</small><b>{selected.activity}</b><div className="task-meta"><span>{selected.currentProject ?? activeProject?.name ?? "Belum ada project"}</span><span>·</span><span>Status diperbarui otomatis</span></div></div><button type="button" className="button button-secondary full-button" onClick={() => setActiveNav("Agents")}>Lihat profil agen　→</button><div className="panel-divider"/><div className="activity-title"><h3>Aktivitas terbaru</h3><button type="button" onClick={() => setActiveNav("Agents")}>Semua agent</button></div><div className="activity-list">{agentCards.filter((agent) => ["WORKING", "REVIEWING", "WAITING"].includes(agent.backendStatus ?? "")).length ? agentCards.filter((agent) => ["WORKING", "REVIEWING", "WAITING"].includes(agent.backendStatus ?? "")).slice(0, 3).map((agent) => <div className="activity-item" key={agent.name}><span className={`activity-avatar ${agent.color}`}>{agent.name[0]}</span><p><b>{agent.name}</b> {agent.activity}<small>{agent.status}</small></p></div>) : <p className="empty-tasks">Semua agent sedang tersedia.</p>}</div><button type="button" className="view-log" onClick={() => setActiveNav("Tasks")}>Lihat timeline tugas　→</button></aside>
          </div>

          <section className="task-composer"><div className="composer-icon">✦</div><div className="composer-copy"><b>Ada pekerjaan baru?</b><small>{activeProject?.status === "PAUSED" ? "Project dijeda. Aktifkan kembali dari menu Projects untuk mengirim brief baru." : activeProject ? "Momo akan membantu menyusun rencana untuk project " + activeProject.name + "." : "Pilih project di sidebar untuk membuat brief."}</small></div><form className="guided-task-form" onSubmit={async (event) => { event.preventDefault(); if (!brief.trim() || submitting) return; if (!activeProjectId) { setSubmitError("Pilih atau buat project terlebih dahulu."); return; } if (activeProject?.status !== "ACTIVE") { setSubmitError("Project sedang dijeda. Aktifkan kembali dari menu Projects sebelum mengirim brief baru."); return; } setSubmitting(true); setSubmitError(""); try { const structuredBrief = composeTaskBrief({ kind: taskKind, scope: taskScope, objective: brief, criteria: acceptanceCriteria, constraints: taskConstraints }); const title = taskTitle.trim() || brief.trim().split(/\r?\n/)[0].slice(0, 80); const response = await fetch(`${API_URL}/tasks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, brief: structuredBrief, projectId: activeProjectId }) }); const createdResponse = await response.json().catch(() => null) as (TaskRecord & { message?: string; taskId?: string }) | null; if (!response.ok) { if (createdResponse?.taskId) { await refreshTasks().catch(() => undefined); setProjects((current) => current.map((project) => project.id === activeProjectId ? { ...project, _count: { tasks: project._count.tasks + 1 } } : project)); setTaskActionError(`${createdResponse.message ?? "Brief tersimpan, tetapi antrean belum tersedia."} ID tugas: ${createdResponse.taskId} · Kirim ulang dari daftar Tasks saat Redis siap.`); setBrief(""); setTaskTitle(""); setAcceptanceCriteria(""); setTaskConstraints(""); setTaskSearch(""); setTaskFilter("ALL"); setTaskPage(1); setActiveNav("Tasks"); return; } throw new Error(createdResponse?.message ?? "API belum siap atau brief belum dapat disimpan."); } if (!createdResponse) throw new Error("Respons API tidak dapat dibaca."); const created = createdResponse as TaskRecord; setTasks((current) => [created, ...current.filter((task) => task.id !== created.id)]); setProjects((current) => current.map((project) => project.id === activeProjectId ? { ...project, _count: { tasks: project._count.tasks + 1 } } : project)); setTaskApiReady(true); setSubmitted(true); setBrief(""); setTaskTitle(""); setAcceptanceCriteria(""); setTaskConstraints(""); } catch (error) { setSubmitError(error instanceof Error ? error.message : "Gagal mengirim brief."); } finally { setSubmitting(false); } }}><label>Judul singkat <span>(opsional)</span><input value={taskTitle} onChange={(event) => { setTaskTitle(event.target.value); setSubmitted(false); setSubmitError(""); }} maxLength={80} placeholder="Contoh: Tambahkan endpoint login"/></label><div className="guided-task-selects"><label>Jenis pekerjaan<select value={taskKind} onChange={(event) => setTaskKind(event.target.value)}><option value="FEATURE">Fitur baru</option><option value="BUG">Perbaikan bug</option><option value="REFACTOR">Refactor</option><option value="DESIGN">Desain / UI</option><option value="OTHER">Lainnya</option></select></label><label>Cakupan<select value={taskScope} onChange={(event) => setTaskScope(event.target.value)}><option value="FULL_STACK">Full-stack</option><option value="FRONTEND">Frontend saja</option><option value="BACKEND">Backend saja</option><option value="OTHER">Lainnya / tentukan dari brief</option></select></label></div><div className="task-template-row" aria-label="Template brief"><span>Mulai dari contoh:</span>{taskBriefTemplates.map((template) => <button key={template.label} type="button" onClick={() => applyTaskBriefTemplate(template)}>{template.label}</button>)}</div><label>Tujuan dan kebutuhan<textarea id="task-input" required minLength={8} maxLength={10000} value={brief} onChange={(event) => { setBrief(event.target.value); setSubmitted(false); setSubmitError(""); }} placeholder="Jelaskan apa yang ingin dibuat atau diperbaiki, siapa penggunanya, dan konteks project…"/></label><label>Kriteria penerimaan <span>(opsional · satu kriteria per baris)</span><textarea value={acceptanceCriteria} onChange={(event) => setAcceptanceCriteria(event.target.value)} maxLength={4000} placeholder={'Contoh:\n- Endpoint memvalidasi input\n- Tampilkan pesan error yang jelas'}/></label><label>Batasan dan catatan <span>(opsional)</span><textarea value={taskConstraints} onChange={(event) => setTaskConstraints(event.target.value)} maxLength={4000} placeholder="Contoh: jangan mengubah skema database; ikuti komponen UI yang sudah ada…"/></label><button className="button button-primary" type="submit" disabled={submitting || activeProject?.status !== "ACTIVE"}>{submitting ? "Mengirim…" : !activeProject ? "Pilih project" : activeProject.status === "PAUSED" ? "Project dijeda" : "Kirim tugas　↑"}</button></form>{submitted && <span className="submitted-note" role="status">Tugas tersimpan di project. Momo akan menyusun rencana kerja.</span>}{submitError && <span className="submitted-note error-note" role="alert">{submitError}</span>}</section>
          <section className="recent-tasks"><div className="recent-heading"><div><h2>Tugas terbaru</h2><p>{taskApiReady ? "Brief dan status pekerjaan di project ini" : "API belum tersambung · Nyalakan backend untuk memuat tugas"}</p></div><button type="button" onClick={() => { refreshTasks().catch(() => setTaskApiReady(false)); }}>↻ Segarkan</button></div>{taskActionError && <p className="task-action-error" role="alert">{taskActionError}</p>}{projectTasks.length ? <div className="task-list">{projectTasks.slice(0, 5).map((task) => { const plan = getWorkPlan(task.events); const designBrief = getDesignBrief(task.events); const qaReview = getQAReview(task.events); const opsReview = getDevOpsReview(task.events); const pendingApproval = task.approvals?.find((approval) => approval.status === "PENDING"); return <article className="task-item" key={task.id}><div className="task-row"><span className="task-row-icon">☷</span><div className="task-row-copy"><b>{task.title}</b><small>{task.project?.name ?? "Client Portal"} · {new Date(task.createdAt).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small></div><span className={`task-status task-status-${task.status.toLowerCase()}`}>{taskStatusLabel(task.status, task.approvals)}</span></div>{designBrief && <details className="design-brief" open={pendingApproval?.action === "APPROVE_DESIGN_BRIEF"}><summary>Brief desain Mochi · {designBrief.screens.length} layar</summary><p>{designBrief.summary}</p><b>Arah visual</b><p>{designBrief.visualDirection}</p>{designBrief.screens.length > 0 && <ul>{designBrief.screens.map((screen, index) => <li key={`${screen.name}-${index}`}><strong>{screen.name}</strong> — {screen.purpose}</li>)}</ul>}</details>}{qaReview && <div className="mini-review">Chiko · {qaReview.findings.length ? `${qaReview.findings.length} temuan` : "tanpa temuan"}</div>}{opsReview && <div className={`mini-review${opsReview.readiness === "READY" ? " mini-review-ready" : " mini-review-warning"}`}>Neko · {opsReview.readiness === "READY" ? "Operasional siap" : "Perlu perhatian"} · {opsReview.checklist.length} pemeriksaan</div>}{plan && <details className="plan-details"><summary>Lihat rencana kerja dari Momo</summary><p>{plan.summary}</p><ol>{plan.steps.map((step, index) => <li key={`${index}-${step.title}`}><b>{step.title}</b><span>{step.agent} · {step.purpose}</span>{step.acceptanceCriteria.length > 0 && <small>Kriteria: {step.acceptanceCriteria.join(" · ")}</small>}</li>)}</ol>{plan.questions.length > 0 && <div className="plan-questions"><b>Perlu klarifikasi</b>{plan.questions.map((question) => <p key={question}>{question}</p>)}</div>}{pendingApproval && <div className="approval-actions"><span>{approvalPrompt(pendingApproval.action)}</span><button type="button" className="approve-button" onClick={() => { void decidePlan(task.id, pendingApproval.id, "APPROVE", pendingApproval.action); }}>{approvalAcceptLabel(pendingApproval.action)}</button><button type="button" className="reject-button" onClick={() => { void decidePlan(task.id, pendingApproval.id, "REJECT", pendingApproval.action); }}>{approvalRejectLabel(pendingApproval.action)}</button></div>}</details>}{task.status === "BLOCKED" && <button type="button" className="retry-task" onClick={() => { void retryTask(task.id); }}>Kirim ulang ke {retryAgentName(task)} →</button>}</article>; })}</div> : <p className="empty-tasks">{taskApiReady ? "Belum ada tugas. Kirim brief pertama Anda di atas." : "Daftar tugas akan muncul setelah API aktif."}</p>}</section>
          <footer className="footer-note"><span>Mad Virtual Intellegent <i>·</i> Workspace pribadi</span><span>Butuh bantuan? <a href="#help">Pusat bantuan</a></span></footer>
        </div>
      </main>
    </div>
  );
}
