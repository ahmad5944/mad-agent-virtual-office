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

The default `AI_MODE=demo` generates a sample plan without calling a model or incurring API usage charges. To use OpenAI planning, set `AI_MODE=openai` and provide `OPENAI_API_KEY` in `backend/.env`.

## Repository preflight

Each project can store a Git URL and local folder. The API checks repositories only under `REPOSITORY_ROOT`; the preflight is read-only. Creating an isolated worktree requires a base commit and a clean working tree. After a task plan is approved, use **Siapkan worktree terisolasi** in Tasks to create a task branch under `.mad-agent/worktrees/<task-id>`; the app records its path and branch. This only prepares the workspace. An AI developer agent does not yet edit or commit code.

## Current scope

The app supports project selection/creation, task briefs, demo/OpenAI plan generation, plan approval, and isolated Git worktree preparation. Code execution by Developer agents, authentication, and external service integrations are not enabled yet. Do not expose the local development API publicly; production deployment requires authentication and production secrets.
