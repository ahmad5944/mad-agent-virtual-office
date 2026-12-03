import { existsSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export function getConfiguredWorktreeRoot() {
  const setting = process.env.AGENT_WORKTREE_ROOT?.trim();
  if (setting && !isAbsolute(setting)) throw new Error("AGENT_WORKTREE_ROOT harus berupa absolute path.");
  return resolve(setting || join(homedir(), ".mad-virtual-intellegent", "worktrees"));
}

export function resolvesInsideDirectory(directory: string, candidate: string) {
  const relativePath = relative(directory, candidate);
  return !relativePath || (relativePath !== ".." && !relativePath.startsWith(`..${sep}`) && !isAbsolute(relativePath));
}

export function resolvePathThroughExistingParents(path: string) {
  let current = resolve(path);
  const remaining: string[] = [];
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) return resolve(path);
    remaining.unshift(basename(current));
    current = parent;
  }
  if (!statSync(current).isDirectory()) throw new Error("AGENT_WORKTREE_ROOT harus menunjuk ke folder.");
  return resolve(realpathSync(current), ...remaining);
}

export function assertWorktreeOutsideRepository(repositoryRoot: string, worktreeRoot: string) {
  if (resolvesInsideDirectory(repositoryRoot, worktreeRoot)) {
    throw new Error("Folder worktree (AGENT_WORKTREE_ROOT) harus berada di luar folder repository project.");
  }
}
