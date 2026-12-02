"use client";

import { type FormEvent, useEffect, useState } from "react";

type Agent = { name: string; role: string; cat: string; color: string; activity: string; status: string };
type TaskEvent = { type: string; message: string };
type ApprovalRecord = { id: string; status: string; action: string };
type TaskRecord = { id: string; title: string; brief: string; status: string; createdAt: string; worktreePath?: string | null; worktreeBranch?: string | null; worktreeCreatedAt?: string | null; project?: { id: string; name: string; repositoryUrl?: string | null; repositoryPath?: string | null }; events?: TaskEvent[]; approvals?: ApprovalRecord[] };
type ProjectRecord = { id: string; name: string; status: string; repositoryUrl?: string | null; repositoryPath?: string | null; _count: { tasks: number } };
type RepositoryStatus = { configured: boolean; available?: boolean; repositoryPath?: string; branch?: string; hasCommit?: boolean; workingTreeClean?: boolean; changedFileCount?: number; untrackedFileCount?: number; remoteUrl?: string | null; remoteMatches?: boolean; readyForWorktree: boolean; blockers: string[]; warnings: string[] };
type WorkPlan = { demo?: boolean; summary: string; steps: { title: string; agent: string; purpose: string; acceptanceCriteria: string[] }[]; questions: string[] };
type ImplementationReport = { summary: string; changedFiles: string[]; verification: string[]; followUps: string[] };
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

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
  ["◈", "Agents"], ["▤", "Deliverables"], ["▥", "Reports"],
];

function Cat({ agent, small = false }: { agent: Agent; small?: boolean }) {
  return <span className={`cat cat-${agent.color}${small ? " cat-small" : ""}`} aria-hidden="true"><span>{agent.cat}</span></span>;
}

function getWorkPlan(events?: TaskEvent[]) {
  const event = events?.find((item) => item.type === "PLAN_READY");
  if (!event) return null;
  try { return JSON.parse(event.message) as WorkPlan; } catch { return null; }
}

function getImplementationReport(events?: TaskEvent[]) {
  const event = events?.find((item) => item.type === "IMPLEMENTATION_READY");
  if (!event) return null;
  try { return JSON.parse(event.message) as ImplementationReport; } catch { return null; }
}

function TaskList({ tasks, onOpen, onDecision, onPrepareWorktree, preparingTaskId, onExecute, executingTaskId, onReview, reviewingTaskId }: { tasks: TaskRecord[]; onOpen: () => void; onDecision?: (taskId: string, approvalId: string, decision: "APPROVE" | "REJECT") => void; onPrepareWorktree?: (taskId: string) => void; preparingTaskId?: string; onExecute?: (taskId: string) => void; executingTaskId?: string; onReview?: (taskId: string, decision: "ACCEPT" | "REQUEST_CHANGES", note?: string) => void; reviewingTaskId?: string }) {
  const [reviewNote, setReviewNote] = useState("");
  const [reviewTaskId, setReviewTaskId] = useState("");
  if (!tasks.length) return <p className="empty-tasks">Belum ada tugas.</p>;
  return <div className="task-list">{tasks.map((task) => {
    const plan = getWorkPlan(task.events);
    const report = getImplementationReport(task.events);
    const approval = task.approvals?.find((item) => item.status === "PENDING");
    const statusLabel: Record<string, string> = { QUEUED: "Dalam antrean", PLANNING: "Momo menyusun rencana", WAITING_APPROVAL: "Menunggu persetujuan", APPROVED: "Rencana disetujui", IN_PROGRESS: "Kiki sedang implementasi", REVIEW: "Siap direview", BLOCKED: "Terblokir", COMPLETED: "Selesai" };
    return <article className="task-item" key={task.id}>
      <div className="task-row"><span className="task-row-icon">☷</span><div className="task-row-copy"><b>{task.title}</b><small>{task.project?.name ?? "Client Portal"} · {new Date(task.createdAt).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small></div><span className={`task-status task-status-${task.status.toLowerCase()}`}>{statusLabel[task.status] ?? task.status}</span></div>
      {plan && <details className="plan-details"><summary>{plan.demo ? "Mode demo · lihat rencana contoh" : "Lihat rencana kerja dari Momo"}</summary><p>{plan.summary}</p><ol>{plan.steps.map((step, index) => <li key={`${index}-${step.title}`}><b>{step.title}</b><span>{step.agent} · {step.purpose}</span>{step.acceptanceCriteria.length > 0 && <small>Kriteria: {step.acceptanceCriteria.join(" · ")}</small>}</li>)}</ol>{plan.questions.length > 0 && <div className="plan-questions"><b>Perlu klarifikasi</b>{plan.questions.map((question) => <p key={question}>{question}</p>)}</div>}{approval && onDecision && <div className="approval-actions"><span>Apakah rencana ini sudah sesuai?</span><button type="button" className="approve-button" onClick={() => onDecision(task.id, approval.id, "APPROVE")}>Setujui rencana</button><button type="button" className="reject-button" onClick={() => onDecision(task.id, approval.id, "REJECT")}>Minta revisi</button></div>}</details>}
      {task.status === "APPROVED" && task.worktreePath && <div className="worktree-ready"><b>Ruang kerja terisolasi siap</b><code>{task.worktreeBranch}</code><small>Kiki hanya akan mengubah branch tugas ini. Tidak ada commit atau push otomatis.</small></div>}
      {task.status === "APPROVED" && !task.worktreePath && task.project?.repositoryPath && onPrepareWorktree && <button type="button" className="prepare-worktree" disabled={Boolean(preparingTaskId)} onClick={() => onPrepareWorktree(task.id)}>{preparingTaskId === task.id ? "Menyiapkan worktree…" : "Siapkan worktree terisolasi →"}</button>}
      {task.status === "APPROVED" && task.worktreePath && onExecute && <button type="button" className="start-implementation" disabled={Boolean(executingTaskId)} onClick={() => onExecute(task.id)}>{executingTaskId === task.id ? "Memulai Kiki…" : "Mulai implementasi dengan Kiki →"}</button>}
      {task.status === "IN_PROGRESS" && <div className="implementation-running"><i/> Kiki sedang mengerjakan branch <code>{task.worktreeBranch}</code></div>}
      {report && <details className="implementation-report" open={task.status === "REVIEW"}><summary>Laporan implementasi Kiki</summary><p>{report.summary}</p><b>File yang diubah</b><ul>{report.changedFiles.map((file) => <li key={file}><code>{file}</code></li>)}</ul>{report.verification.length > 0 && <><b>Verifikasi</b><ul>{report.verification.map((item) => <li key={item}>{item}</li>)}</ul></>}{report.followUps.length > 0 && <><b>Perlu ditinjau</b><ul>{report.followUps.map((item) => <li key={item}>{item}</li>)}</ul></>}</details>}
      {task.status === "REVIEW" && onReview && <div className="human-review"><b>Review hasil kerja</b><small>Periksa perubahan pada branch sebelum menerima hasil.</small><textarea value={reviewTaskId === task.id ? reviewNote : ""} onChange={(event) => { setReviewTaskId(task.id); setReviewNote(event.target.value); }} maxLength={3000} placeholder="Jika meminta revisi, tuliskan perubahan yang perlu dilakukan…"/><div><button type="button" className="accept-implementation" disabled={Boolean(reviewingTaskId)} onClick={() => onReview(task.id, "ACCEPT")}>{reviewingTaskId === task.id ? "Menyimpan…" : "Terima hasil"}</button><button type="button" className="request-changes" disabled={Boolean(reviewingTaskId) || !(reviewTaskId === task.id && reviewNote.trim())} onClick={() => onReview(task.id, "REQUEST_CHANGES", reviewNote)}>{reviewingTaskId === task.id ? "Mengirim…" : "Minta revisi"}</button></div></div>}
      {task.status === "BLOCKED" && <button type="button" className="retry-task" onClick={onOpen}>Tinjau brief di Virtual Office →</button>}
    </article>;
  })}</div>;
}

export default function Home() {
  const [activeNav, setActiveNav] = useState("Virtual Office");
  const [selected, setSelected] = useState(agents[2]);
  const [brief, setBrief] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState("");
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [repositoryUrl, setRepositoryUrl] = useState("");
  const [repositoryPath, setRepositoryPath] = useState("");
  const [projectError, setProjectError] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);
  const [repositoryStatus, setRepositoryStatus] = useState<{ projectId: string; data: RepositoryStatus } | null>(null);
  const [checkingRepository, setCheckingRepository] = useState(false);
  const [taskApiReady, setTaskApiReady] = useState(true);
  const [taskActionError, setTaskActionError] = useState("");
  const [preparingWorktreeId, setPreparingWorktreeId] = useState("");
  const [executingTaskId, setExecutingTaskId] = useState("");
  const [reviewingTaskId, setReviewingTaskId] = useState("");

  useEffect(() => {
    fetch(`${API_URL}/tasks`).then((response) => {
      if (!response.ok) throw new Error("API unavailable");
      return response.json() as Promise<TaskRecord[]>;
    }).then(setTasks).catch(() => setTaskApiReady(false));
    fetch(`${API_URL}/projects`).then((response) => {
      if (!response.ok) throw new Error("API unavailable");
      return response.json() as Promise<ProjectRecord[]>;
    }).then((records) => { setProjects(records); setActiveProjectId((current) => current || records.find((project) => project.name === "Mad Virtual Intellegent")?.id || records.find((project) => project.name === "Client Portal")?.id || records[0]?.id || ""); }).catch(() => undefined);
  }, []);

  const activeProject = projects.find((project) => project.id === activeProjectId);
  const projectTasks = tasks.filter((task) => task.project?.id === activeProjectId);
  const pendingCount = projectTasks.filter((task) => ["WAITING_APPROVAL", "REVIEW"].includes(task.status)).length;
  const completedCount = projectTasks.filter((task) => task.status === "COMPLETED").length;
  const deliverableTasks = projectTasks.filter((task) => ["REVIEW", "COMPLETED"].includes(task.status));
  const activeCount = projectTasks.filter((task) => ["QUEUED", "PLANNING", "IN_PROGRESS"].includes(task.status)).length;
  const pageDescriptions: Record<string, string> = {
    Dashboard: "Ringkasan workspace, pekerjaan, dan aktivitas terbaru.",
    Projects: "Daftar project yang dikelola dalam workspace Anda.",
    Tasks: "Pantau brief, rencana kerja, dan persetujuan tim AI.",
    Agents: "Kenali peran dan aktivitas setiap anggota tim AI.",
    Deliverables: "Hasil pekerjaan yang sudah benar-benar dibuat oleh tim.",
    Reports: "Ringkasan progres berdasarkan status pekerjaan saat ini.",
  };

  async function refreshTasks() {
    const response = await fetch(`${API_URL}/tasks`);
    if (!response.ok) throw new Error("Daftar tugas tidak dapat dimuat.");
    setTasks(await response.json() as TaskRecord[]);
    setTaskApiReady(true);
  }

  async function decidePlan(taskId: string, approvalId: string, decision: "APPROVE" | "REJECT") {
    setTaskActionError("");
    try {
      const response = await fetch(`${API_URL}/tasks/${taskId}/approvals/${approvalId}/decision`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }),
      });
      if (!response.ok) throw new Error("Keputusan belum dapat disimpan.");
      await refreshTasks();
    } catch (error) { setTaskActionError(error instanceof Error ? error.message : "Gagal menyimpan keputusan."); }
  }

  async function prepareWorktree(taskId: string) {
    if (preparingWorktreeId) return;
    setPreparingWorktreeId(taskId);
    setTaskActionError("");
    try {
      const response = await fetch(`${API_URL}/tasks/${taskId}/worktree`, { method: "POST" });
      const result = await response.json() as { message?: string; blockers?: string[] };
      if (!response.ok) throw new Error([result.message, ...(result.blockers ?? [])].filter(Boolean).join(" ") || "Worktree belum dapat disiapkan.");
      await refreshTasks();
    } catch (error) { setTaskActionError(error instanceof Error ? error.message : "Worktree belum dapat disiapkan."); }
    finally { setPreparingWorktreeId(""); }
  }

  async function executeTask(taskId: string) {
    if (executingTaskId) return;
    setExecutingTaskId(taskId);
    setTaskActionError("");
    try {
      const response = await fetch(`${API_URL}/tasks/${taskId}/execute`, { method: "POST" });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message ?? "Kiki belum dapat memulai implementasi.");
      await refreshTasks();
    } catch (error) { setTaskActionError(error instanceof Error ? error.message : "Kiki belum dapat memulai implementasi."); }
    finally { setExecutingTaskId(""); }
  }

  async function reviewImplementation(taskId: string, decision: "ACCEPT" | "REQUEST_CHANGES", note?: string) {
    if (reviewingTaskId) return;
    setReviewingTaskId(taskId);
    setTaskActionError("");
    try {
      const response = await fetch(`${API_URL}/tasks/${taskId}/review`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision, note }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message ?? "Keputusan review belum dapat disimpan.");
      await refreshTasks();
    } catch (error) { setTaskActionError(error instanceof Error ? error.message : "Keputusan review belum dapat disimpan."); }
    finally { setReviewingTaskId(""); }
  }

  async function retryTask(taskId: string) {
    setTaskActionError("");
    try {
      const response = await fetch(`${API_URL}/tasks/${taskId}/retry`, { method: "POST" });
      if (!response.ok) throw new Error("Tugas belum dapat dikirim ulang. Pastikan API key dan Redis tersedia.");
      await refreshTasks();
    } catch (error) { setTaskActionError(error instanceof Error ? error.message : "Gagal mengirim ulang tugas."); }
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (projectName.trim().length < 2 || creatingProject) return;
    setCreatingProject(true);
    setProjectError("");
    try {
      const response = await fetch(`${API_URL}/projects`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: projectName.trim(), description: projectDescription.trim(), repositoryUrl: repositoryUrl.trim() || undefined, repositoryPath: repositoryPath.trim() || undefined }) });
      const created = await response.json() as ProjectRecord & { message?: string };
      if (!response.ok) throw new Error(created.message ?? "Project belum dapat dibuat.");
      setProjects((current) => [created, ...current.filter((project) => project.id !== created.id)]);
      setActiveProjectId(created.id);
      setProjectName("");
      setProjectDescription("");
      setRepositoryUrl("");
      setRepositoryPath("");
      setProjectFormOpen(false);
    } catch (error) { setProjectError(error instanceof Error ? error.message : "Project belum dapat dibuat."); }
    finally { setCreatingProject(false); }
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
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#home"><span className="brand-mark">🐾</span><span>Mad Virtual<span className="brand-light"> Intellegent</span><small>AI PROJECT STUDIO</small></span></a>
        <button className="workspace-select"><span className="workspace-avatar">AD</span><span><b>Ahmad&apos;s Workspace</b><small>Personal workspace</small></span><span className="chevron">⌄</span></button>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="nav-list" aria-label="Menu utama">
          {nav.map(([icon, label]) => <button key={label} onClick={() => setActiveNav(label)} className={`nav-item${activeNav === label ? " active" : ""}`}><span className="nav-icon">{icon}</span>{label}{label === "Tasks" && <span className="nav-count">{tasks.length}</span>}</button>)}
        </nav>
        <div className="sidebar-bottom"><div className="nav-caption">PROJECT</div><div className="sidebar-projects">{projects.map((project, index) => <button key={project.id} className={`project-link${activeProjectId === project.id ? " project-link-active" : ""}`} onClick={() => { setActiveProjectId(project.id); setRepositoryStatus(null); }}><span className={`project-dot${index % 2 ? " mint" : ""}`} />{project.name}</button>)}</div><button className="add-project" onClick={() => { setProjectFormOpen(true); setActiveNav("Projects"); setProjectError(""); }}>＋ Buat project</button><div className="profile"><div className="profile-avatar">AD</div><div><b>Ahmad Daffa</b><small>Owner</small></div><span className="profile-more">···</span></div></div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div className="breadcrumbs">Workspace <span>/</span> {activeProject?.name ?? "Pilih project"} <span>/</span> <b>{activeNav}</b></div><div className="top-actions"><span className="connection"><i /> API {taskApiReady ? "tersambung" : "belum tersambung"}</span><button className="icon-button" aria-label="Notifikasi">♧<i className="notification-dot" /></button><div className="top-avatar">AD</div></div></header>
        <div className={`page-content${activeNav === "Virtual Office" ? "" : " page-content-other"}`}>
          {activeNav !== "Virtual Office" && <section className="workspace-view">
            <div className="page-heading"><div><div className="eyebrow">MAD VIRTUAL INTELLEGENT <span>·</span> WORKSPACE</div><h1>{activeNav}</h1><p>{pageDescriptions[activeNav] ?? "Pantau workspace Anda."}</p></div><div className="heading-actions">{activeNav === "Tasks" && <button className="button button-primary" onClick={() => { setActiveNav("Virtual Office"); window.setTimeout(() => document.getElementById("task-input")?.focus(), 0); }}>＋ Tugas baru</button>}</div></div>
            {activeNav === "Dashboard" && <><section className="summary-row"><div className="summary-card"><span className="summary-icon violet">▣</span><div><small>PROJECT AKTIF</small><strong>{projects.length}</strong></div><span className="summary-foot">di workspace</span></div><div className="summary-card"><span className="summary-icon green">✓</span><div><small>TUGAS SELESAI</small><strong>{completedCount}</strong></div><span className="summary-foot">siap dilaporkan</span></div><div className="summary-card"><span className="summary-icon yellow">↻</span><div><small>SEDANG BERJALAN</small><strong>{activeCount}</strong></div><span className="summary-foot">dalam antrean/planning</span></div><div className="summary-card"><span className="summary-icon coral">◷</span><div><small>MENUNGGU REVIEW</small><strong>{pendingCount}</strong></div><span className="summary-foot review-foot">perlu keputusan Anda</span></div></section><section className="workspace-card"><div className="recent-heading"><div><h2>Project terbaru</h2><p>Project aktif di workspace</p></div><button onClick={() => setActiveNav("Projects")}>Lihat semua →</button></div><div className="workspace-grid">{projects.slice(0, 4).map((project) => <button className="workspace-tile" key={project.id} onClick={() => { setActiveProjectId(project.id); setActiveNav("Virtual Office"); }}><span className="workspace-tile-icon">▣</span><b>{project.name}</b><small>{project._count.tasks} tugas · {project.status.toLowerCase()}</small></button>)}{projects.length === 0 && <p className="empty-tasks">Belum ada project.</p>}</div></section><section className="workspace-card"><div className="recent-heading"><div><h2>Tugas terbaru</h2><p>Brief yang baru masuk</p></div><button onClick={() => setActiveNav("Tasks")}>Buka daftar →</button></div>{taskActionError && <p className="task-action-error" role="alert">{taskActionError}</p>}<TaskList tasks={projectTasks.slice(0, 5)} onOpen={() => setActiveNav("Tasks")} onDecision={(taskId, approvalId, decision) => { void decidePlan(taskId, approvalId, decision); }} onPrepareWorktree={(taskId) => { void prepareWorktree(taskId); }} preparingTaskId={preparingWorktreeId} onExecute={(taskId) => { void executeTask(taskId); }} executingTaskId={executingTaskId} onReview={(taskId, decision, note) => { void reviewImplementation(taskId, decision, note); }} reviewingTaskId={reviewingTaskId} /></section></>}
            {activeNav === "Projects" && <><section className="workspace-card"><div className="recent-heading"><div><h2>Semua project</h2><p>{projects.length} project aktif · pilih project untuk mengerjakan brief di dalamnya</p></div><div className="project-heading-actions"><button className="button button-secondary" onClick={() => void checkRepository()} disabled={!activeProjectId || checkingRepository}>{checkingRepository ? "Memeriksa…" : "Periksa repo aktif"}</button><button className="button button-primary" onClick={() => setProjectFormOpen((open) => !open)}>＋ Project baru / hubungkan repo</button></div></div>{projectError && <p className="task-action-error" role="alert">{projectError}</p>}{repositoryStatus?.projectId === activeProjectId && <div className={`repo-status${repositoryStatus.data.readyForWorktree ? " repo-status-ready" : " repo-status-blocked"}`}><div><b>{repositoryStatus.data.readyForWorktree ? "Repo siap untuk worktree terisolasi" : "Pemeriksaan repo"}</b><small>{repositoryStatus.data.branch ? `Branch ${repositoryStatus.data.branch}` : "Branch belum terbaca"}{repositoryStatus.data.hasCommit ? " · commit dasar tersedia" : " · belum ada commit dasar"}{repositoryStatus.data.workingTreeClean ? " · working tree bersih" : ` · ${repositoryStatus.data.changedFileCount ?? 0} perubahan, ${repositoryStatus.data.untrackedFileCount ?? 0} belum dilacak`}</small></div>{repositoryStatus.data.blockers.map((blocker) => <p key={blocker}>{blocker}</p>)}{repositoryStatus.data.warnings.map((warning) => <p className="repo-warning" key={warning}>{warning}</p>)}{repositoryStatus.data.remoteUrl && <small>Origin: {repositoryStatus.data.remoteUrl}</small>}</div>}{projectFormOpen && <form className="project-form" onSubmit={(event) => { void createProject(event); }}><label>Nama project<input required minLength={2} maxLength={80} value={projectName} onChange={(event) => setProjectName(event.target.value)} placeholder="Contoh: Aplikasi inventori"/></label><label>Deskripsi <span>(opsional)</span><textarea maxLength={500} value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} placeholder="Tujuan atau konteks project"/></label><label>URL Git repo <span>(opsional, HTTPS atau SSH)</span><input maxLength={500} value={repositoryUrl} onChange={(event) => setRepositoryUrl(event.target.value)} placeholder="https://github.com/owner/repository.git"/></label><label>Folder repo lokal <span>(opsional; di mesin backend)</span><input maxLength={500} value={repositoryPath} onChange={(event) => setRepositoryPath(event.target.value)} placeholder="D:\\Projects\\my-repository"/></label>{projectError && <p className="task-action-error" role="alert">{projectError}</p>}<div className="project-form-actions"><button type="button" className="button button-secondary" onClick={() => setProjectFormOpen(false)}>Batal</button><button type="submit" className="button button-primary" disabled={creatingProject}>{creatingProject ? "Menyimpan…" : "Simpan project"}</button></div></form>}<div className="workspace-grid">{projects.map((project) => <button className={`workspace-tile${activeProjectId === project.id ? " workspace-tile-selected" : ""}`} key={project.id} onClick={() => { setActiveProjectId(project.id); setRepositoryStatus(null); setProjectFormOpen(false); }}><span className="workspace-tile-icon">▣</span><b>{project.name}</b><small>{project._count.tasks} tugas · {project.status.toLowerCase()}</small><small>{project.repositoryUrl ? "🔗 Repo tersambung" : "Repo belum ditautkan"}</small>{project.repositoryUrl && <small className="repo-reference">{project.repositoryUrl}</small>}{project.repositoryPath && <small className="repo-reference">{project.repositoryPath}</small>}</button>)}{projects.length === 0 && <p className="empty-tasks">Belum ada project aktif.</p>}</div></section></>}
            {activeNav === "Tasks" && <section className="workspace-card"><div className="recent-heading"><div><h2>Tugas · {activeProject?.name ?? "Project belum dipilih"}</h2><p>{projectTasks.length} tugas di project ini</p></div><button onClick={() => { refreshTasks().catch(() => setTaskApiReady(false)); }}>↻ Segarkan</button></div>{taskActionError && <p className="task-action-error" role="alert">{taskActionError}</p>}<TaskList tasks={projectTasks} onOpen={() => setActiveNav("Virtual Office")} onDecision={(taskId, approvalId, decision) => { void decidePlan(taskId, approvalId, decision); }} onPrepareWorktree={(taskId) => { void prepareWorktree(taskId); }} preparingTaskId={preparingWorktreeId} onExecute={(taskId) => { void executeTask(taskId); }} executingTaskId={executingTaskId} onReview={(taskId, decision, note) => { void reviewImplementation(taskId, decision, note); }} reviewingTaskId={reviewingTaskId} /></section>}
            {activeNav === "Agents" && <section className="workspace-grid agent-directory">{agents.map((agent) => <article className="workspace-tile agent-tile" key={agent.name}><Cat agent={agent}/><b>{agent.name}</b><small>{agent.role}</small><span className="status-pill"><i/> {agent.status}</span><p>{agent.activity}</p></article>)}</section>}
            {activeNav === "Deliverables" && <section className="workspace-card"><div className="recent-heading"><div><h2>Hasil pekerjaan</h2><p>Branch implementasi yang menunggu review dan hasil yang sudah diterima.</p></div></div>{deliverableTasks.length > 0 ? <TaskList tasks={deliverableTasks} onOpen={() => setActiveNav("Tasks")}/> : <div className="empty-workspace"><span>▤</span><b>Belum ada deliverable</b><p>Setujui rencana di menu Tasks, siapkan worktree, lalu mulai implementasi dengan Kiki untuk menghasilkan branch review.</p><button className="button button-secondary" onClick={() => setActiveNav("Tasks")}>Buka daftar tugas</button></div>}</section>}
            {activeNav === "Reports" && <><section className="summary-row"><div className="summary-card"><span className="summary-icon violet">☷</span><div><small>TOTAL TUGAS</small><strong>{tasks.length}</strong></div></div><div className="summary-card"><span className="summary-icon green">✓</span><div><small>SELESAI</small><strong>{completedCount}</strong></div></div><div className="summary-card"><span className="summary-icon yellow">↻</span><div><small>AKTIF</small><strong>{activeCount}</strong></div></div><div className="summary-card"><span className="summary-icon coral">◷</span><div><small>MENUNGGU REVIEW</small><strong>{pendingCount}</strong></div></div></section><section className="workspace-card"><h2>Status pekerjaan</h2><p className="report-note">Data dihitung dari {tasks.length} tugas yang tersimpan. Belum ada estimasi waktu atau metrik biaya API.</p>{[["Selesai", completedCount], ["Berjalan", activeCount], ["Menunggu review", pendingCount], ["Terblokir", tasks.filter((task) => task.status === "BLOCKED").length]].map(([label, count]) => <div className="report-row" key={label}><span>{label}</span><b>{count}</b><div className="progress-track"><span style={{ width: `${tasks.length ? Math.min(100, Number(count) / tasks.length * 100) : 0}%` }}/></div></div>)}</section></>}
          </section>}
          <div className="page-heading"><div><div className="eyebrow">SELASA, 1 DESEMBER 2026 <span>·</span> {activeProject?.name ?? "WORKSPACE"}</div><h1>Virtual Office</h1><p>Pantau tim AI dan progres project Anda dalam satu tempat.</p></div><div className="heading-actions"><button className="button button-secondary" onClick={() => setActiveNav("Projects")}>⌑ Pilih project</button><button className="button button-primary" onClick={() => document.getElementById("task-input")?.focus()}>＋ Tugas baru</button></div></div>

                    <section className="summary-row" aria-label="Ringkasan project"><div className="summary-card"><span className="summary-icon violet">▧</span><div><small>PROGRESS PROJECT</small><strong>{projectTasks.length ? Math.round(completedCount / projectTasks.length * 100) : 0}%</strong><div className="progress-track"><span style={{ width: `${projectTasks.length ? Math.round(completedCount / projectTasks.length * 100) : 0}%` }} /></div></div><span className="summary-foot">berdasarkan status tugas</span></div><div className="summary-card"><span className="summary-icon green">✓</span><div><small>TUGAS SELESAI</small><strong>{completedCount} <em>/ {projectTasks.length}</em></strong></div><span className="summary-foot">tercatat di project</span></div><div className="summary-card"><span className="summary-icon yellow">♙</span><div><small>AGEN AKTIF</small><strong>{agents.length} <em>/ {agents.length}</em></strong></div><span className="summary-foot"><i className="live-dot" /> Tim terdaftar</span></div><div className="summary-card"><span className="summary-icon coral">◷</span><div><small>MENUNGGU REVIEW</small><strong>{pendingCount}</strong></div><span className="summary-foot review-foot">Perlu perhatian Anda</span></div></section>

          <div className="section-heading"><div><h2>Cozy Creative Hub</h2><p>Denah kantor · Pilih agen untuk melihat aktivitasnya</p></div><div className="floor-legend"><span><i className="legend-working" /> Bekerja</span><span><i className="legend-idle" /> Istirahat</span><button className="button button-secondary zoom-button">−　100%　＋</button></div></div>

          <div className="office-layout">
            <section className="floorplan" aria-label="Denah 2D virtual office">
              <div className="room meeting-room"><div className="room-label"><span>MEETING ROOM</span><small>Daily sync</small></div><div className="meeting-screen"><b>SPRINT PLANNING</b><span>▂ ▅ ▃ ▇ ▄</span></div><div className="meeting-table"><span className="chair c1"/><span className="chair c2"/><span className="chair c3"/><span className="chair c4"/><span className="table-note">AGENDA · SPRINT 08</span></div><button className="room-agent meeting-momo" onClick={() => setSelected(agents[0])}><Cat agent={agents[0]} small/><small>Momo</small></button><button className="room-agent meeting-mimi" onClick={() => setSelected(agents[1])}><Cat agent={agents[1]} small/><small>Mimi</small></button></div>
              <div className="room kitchen-room"><div className="room-label"><span>KITCHEN &amp; LOUNGE</span><small>Recharge corner</small></div><div className="kitchen-counter"><span>☕</span><span>◉</span><span>▤</span><span>◌</span></div><div className="lounge-sofa"><i/><i/><i/></div><div className="coffee-table">☕<br/><small>COFFEE</small></div><span className="plant plant-kitchen">♣</span></div>
              <div className="room restroom-room"><div className="room-label"><span>RESTROOMS</span></div><div className="stall"><b>♟</b><small>01</small></div><div className="stall"><b>♙</b><small>02</small></div></div>
              <div className="room work-room"><div className="room-label"><span>OPEN WORK AREA</span><small>Focus time · 4 agents</small></div><div className="desk-grid">
                {[agents[2], agents[3], agents[4], agents[5]].map((agent, index) => <button className={`work-desk desk-${index + 1}`} key={agent.name} onClick={() => setSelected(agent)}><span className="monitor">{index % 2 === 0 ? "▥" : "⌘"}</span><span className="keyboard"/><Cat agent={agent}/><b className="desk-agent-name">{agent.name}</b></button>)}
                </div><span className="plant plant-work">♣</span><span className="plant plant-work-2">♣</span></div>
              <div className="room game-room"><div className="room-label"><span>GAME ROOM</span><small>Break time</small></div><div className="arcade arcade-one"><small>ARCADE</small><b>✦</b><i>● ●</i></div><div className="arcade arcade-two"><small>ARCADE</small><b>♫</b><i>● ●</i></div><div className="beanbag bean-one"/><div className="beanbag bean-two"/><div className="game-tv"/></div>
              <div className="room studio-room"><div className="room-label"><span>CREATIVE STUDIO</span><small>Design in progress</small></div><div className="design-board"><span>◉</span><span>▧</span><span>▤</span></div><div className="studio-table"/><button className="room-agent studio-mochi" onClick={() => setSelected(agents[4])}><Cat agent={agents[4]} small/><small>Mochi</small></button></div>
              <div className="hallway"><span>HALLWAY</span><i>↔</i><b>· · · · · · · · · · ·</b></div>
              <div className="room gym-room"><div className="room-label"><span>GYM</span></div><div className="treadmill">◉━━━━</div><div className="weights">●━●</div></div>
              <div className="room qa-room"><div className="room-label"><span>QA LAB</span><small>Test bench</small></div><div className="test-screen">✓　×　!</div><span className="lab-tools">⌕　⚙　▤</span><button className="room-agent qa-chiko" onClick={() => setSelected(agents[5])}><Cat agent={agents[5]} small/><small>Chiko</small></button></div>
              <div className="room ops-room"><div className="room-label"><span>OPS ROOM</span></div><div className="server-rack"><i/><i/><i/></div><div className="server-rack"><i/><i/><i/></div><button className="room-agent ops-neko" onClick={() => setSelected(agents[6])}><Cat agent={agents[6]} small/><small>Neko</small></button></div>
              <div className="room focus-room"><div className="room-label"><span>FOCUS ROOM</span><small>Quiet zone</small></div><div className="focus-lamp">◉</div><div className="focus-chair"/><div className="focus-desk"/></div>
            </section>

            <aside className="agent-panel"><div className="panel-title"><div><h3>Agent aktif</h3><p>6 dari 7 agen bekerja</p></div><button className="more-button" aria-label="Lainnya">···</button></div><div className="selected-agent"><Cat agent={selected}/><div><b>{selected.name}</b><small>{selected.role}</small><span className="status-pill"><i/> {selected.status}</span></div></div><div className="current-task"><small>SEDANG DIKERJAKAN</small><b>{selected.activity}</b><div className="task-meta"><span>Client Portal</span><span>·</span><span>Update baru saja</span></div></div><button className="button button-secondary full-button">Lihat profil agen　→</button><div className="panel-divider"/><div className="activity-title"><h3>Aktivitas terbaru</h3><button>Lihat semua</button></div><div className="activity-list"><div className="activity-item"><span className="activity-avatar blue">P</span><p><b>Piko</b> mengirim rancangan API untuk direview<small>4 menit lalu</small></p></div><div className="activity-item"><span className="activity-avatar pink">M</span><p><b>Mochi</b> menyelesaikan user flow login<small>12 menit lalu</small></p></div><div className="activity-item"><span className="activity-avatar orange">C</span><p><b>Chiko</b> menemukan 2 skenario edge case<small>28 menit lalu</small></p></div></div><button className="view-log">Buka activity log　→</button></aside>
          </div>

          <section className="task-composer"><div className="composer-icon">✦</div><div className="composer-copy"><b>Ada pekerjaan baru?</b><small>Momo akan membantu menyusun rencana untuk project {activeProject?.name ?? "terpilih"}.</small></div><form onSubmit={async (event) => { event.preventDefault(); if (!brief.trim() || submitting) return; if (!activeProjectId) { setSubmitError("Pilih atau buat project terlebih dahulu."); return; } setSubmitting(true); setSubmitError(""); try { const response = await fetch(`${API_URL}/tasks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brief: brief.trim(), projectId: activeProjectId }) }); if (!response.ok) throw new Error("API belum siap atau brief belum dapat disimpan."); const created = await response.json() as TaskRecord; setTasks((current) => [created, ...current.filter((task) => task.id !== created.id)]); setProjects((current) => current.map((project) => project.id === activeProjectId ? { ...project, _count: { tasks: project._count.tasks + 1 } } : project)); setTaskApiReady(true); setSubmitted(true); setBrief(""); } catch (error) { setSubmitError(error instanceof Error ? error.message : "Gagal mengirim brief."); } finally { setSubmitting(false); } }}><input id="task-input" value={brief} onChange={(event) => { setBrief(event.target.value); setSubmitted(false); setSubmitError(""); }} placeholder="Contoh: Buat endpoint API untuk halaman login..."/><button className="button button-primary" type="submit" disabled={submitting}>{submitting ? "Mengirim…" : "Kirim tugas　↑"}</button></form>{submitted && <span className="submitted-note" role="status">Tugas tersimpan di project. Momo akan menyusun rencana kerja.</span>}{submitError && <span className="submitted-note error-note" role="alert">{submitError}</span>}</section>
          <section className="recent-tasks"><div className="recent-heading"><div><h2>Tugas terbaru</h2><p>{taskApiReady ? "Brief dan status pekerjaan di project ini" : "API belum tersambung · Nyalakan backend untuk memuat tugas"}</p></div><button type="button" onClick={() => { refreshTasks().catch(() => setTaskApiReady(false)); }}>↻ Segarkan</button></div>{taskActionError && <p className="task-action-error" role="alert">{taskActionError}</p>}{projectTasks.length ? <div className="task-list">{projectTasks.slice(0, 5).map((task) => { const plan = getWorkPlan(task.events); const pendingApproval = task.approvals?.find((approval) => approval.status === "PENDING"); return <article className="task-item" key={task.id}><div className="task-row"><span className="task-row-icon">☷</span><div className="task-row-copy"><b>{task.title}</b><small>{task.project?.name ?? "Client Portal"} · {new Date(task.createdAt).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small></div><span className={`task-status task-status-${task.status.toLowerCase()}`}>{task.status === "QUEUED" ? "Dalam antrean" : task.status === "PLANNING" ? "Momo menyusun rencana" : task.status === "WAITING_APPROVAL" ? "Menunggu persetujuan" : task.status === "APPROVED" ? "Rencana disetujui" : task.status === "BLOCKED" ? "Terblokir" : task.status}</span></div>{plan && <details className="plan-details"><summary>{plan.demo ? "Mode demo · lihat rencana contoh" : "Lihat rencana kerja dari Momo"}</summary><p>{plan.summary}</p><ol>{plan.steps.map((step, index) => <li key={`${index}-${step.title}`}><b>{step.title}</b><span>{step.agent} · {step.purpose}</span>{step.acceptanceCriteria.length > 0 && <small>Kriteria: {step.acceptanceCriteria.join(" · ")}</small>}</li>)}</ol>{plan.questions.length > 0 && <div className="plan-questions"><b>Perlu klarifikasi</b>{plan.questions.map((question) => <p key={question}>{question}</p>)}</div>}{pendingApproval && <div className="approval-actions"><span>Apakah rencana ini sudah sesuai?</span><button type="button" className="approve-button" onClick={() => { void decidePlan(task.id, pendingApproval.id, "APPROVE"); }}>Setujui rencana</button><button type="button" className="reject-button" onClick={() => { void decidePlan(task.id, pendingApproval.id, "REJECT"); }}>Minta revisi</button></div>}</details>}{task.status === "BLOCKED" && <button type="button" className="retry-task" onClick={() => { void retryTask(task.id); }}>Kirim ulang ke Momo →</button>}</article>; })}</div> : <p className="empty-tasks">{taskApiReady ? "Belum ada tugas. Kirim brief pertama Anda di atas." : "Daftar tugas akan muncul setelah API aktif."}</p>}</section>
          <footer className="footer-note"><span>Mad Virtual Intellegent <i>·</i> Workspace pribadi</span><span>Butuh bantuan? <a href="#help">Pusat bantuan</a></span></footer>
        </div>
      </main>
    </div>
  );
}
