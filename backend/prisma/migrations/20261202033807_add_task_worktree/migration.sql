-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "worktreeBranch" TEXT,
ADD COLUMN     "worktreeCreatedAt" TIMESTAMP(3),
ADD COLUMN     "worktreePath" TEXT;
