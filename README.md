# Mad Virtual Intellegent

AI Virtual Office app for managing projects and a team of AI agents.

## Structure

- `frontend/` — Next.js web app and Cozy Creative Hub virtual office.
- `backend/` — NestJS API, Prisma schema/migrations, and BullMQ worker.
- `docker-compose.yml` — local PostgreSQL and Redis services.

## Local setup

Run these commands from the repository root in PowerShell:

```powershell
npm install
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
# Set REPOSITORY_ROOT in backend/.env to the parent folder allowed for local Git repository checks.
docker compose up -d
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev:all
```

Open `http://localhost:3000`; the API runs at `http://localhost:4000`.

The default `AI_MODE=demo` generates a sample plan without calling a model or incurring API usage charges. To use OpenAI planning and coding, set `AI_MODE=openai` and provide `OPENAI_API_KEY` in `backend/.env`. Coding uses `AGENT_SANDBOX=docker` and a Node sandbox image (default `node:22-bookworm-slim`); the sandbox container has networking disabled and receives only the task worktree. The model API call still uses the configured OpenAI API and may incur usage charges.

## Repository preflight

Each project can store a Git URL and local folder. The API checks repositories only under `REPOSITORY_ROOT`; the preflight is read-only. Creating an isolated worktree requires a base commit and a clean working tree. After a task plan is approved, use **Siapkan worktree terisolasi** in Tasks, then **Mulai implementasi dengan Kiki** to start a task branch under `.mad-agent/worktrees/<task-id>`. Kiki edits only that branch in a Docker sandbox with network access disabled. It does not commit or push; use **Terima hasil** to finish the task or add a review note with **Minta revisi** to send Kiki back to that branch.

## Current scope

The app supports project selection/creation, task briefs, demo/OpenAI plan generation, plan approval, isolated worktree preparation, opt-in Kiki implementation in Docker, and human acceptance or revision requests. Automated QA, authentication, and external service integrations are not enabled yet. Do not expose the local development API publicly; production deployment requires authentication and production secrets.
