import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL must be set to seed the database.");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

async function main() {
  const workspace = await prisma.workspace.upsert({
    where: { slug: "ahmad-workspace" },
    update: {},
    create: { slug: "ahmad-workspace", name: "Ahmad's Workspace" },
  });

  await prisma.project.upsert({
    where: { workspaceId_name: { workspaceId: workspace.id, name: "Client Portal" } },
    update: {},
    create: { workspaceId: workspace.id, name: "Client Portal", description: "Project contoh untuk memulai workspace." },
  });

  const agents = [
    ["momo", "Momo", "PM · Leader"], ["mimi", "Mimi", "BA / SA · Analytical"],
    ["piko", "Piko", "Senior Developer · Mentor"], ["kiki", "Kiki", "Developer · Focused"],
    ["mochi", "Mochi", "Designer · Creative"], ["chiko", "Chiko", "QA · Detail-oriented"],
    ["neko", "Neko", "DevOps · Reliable"],
  ];

  for (const [id, name, role] of agents) {
    await prisma.agent.upsert({ where: { id }, update: { name, role }, create: { id, name, role } });
  }
}

main().finally(async () => prisma.$disconnect());
