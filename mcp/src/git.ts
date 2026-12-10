// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { safeProjectFile } from "./paths.js";

const exec = promisify(execFile);

/** Runs git directly (execFile, no shell), so arguments are never interpreted as shell commands.
 *  --no-optional-locks stops commands like status from refreshing .git/index: the tools using this are read-only. */
export async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await exec("git", ["--no-optional-locks", ...args], { cwd, maxBuffer: 50 * 1024 * 1024, windowsHide: true });
  return stdout;
}

/** Files git tracks or would track: the owner's own code, without ignored folders and downloaded projects.
 *  null when the folder is not in a git repository, or git ignores all of it. */
export async function ownFiles(cwd: string): Promise<Set<string> | null> {
  try {
    const list = (await git(cwd, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"])).split("\0").filter(Boolean);
    return list.length ? new Set(list) : null;
  } catch { return null; }
}

/** Turns a commit, branch or tag into its commit hash. Passing the raw text to git diff would let a value such as
 *  "--output=file" act as an option and overwrite that file. */
async function resolveCommit(cwd: string, ref: string): Promise<string> {
  if (!ref.startsWith("-")) {
    try { return (await git(cwd, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`])).trim(); } catch { /* unknown ref */ }
  }
  throw new Error(`Unknown commit or branch: ${ref}`);
}

// Never run a diff or text-conversion program that the repository's git config names.
const DIFF = ["diff", "--no-ext-diff", "--no-textconv"];

export interface ChangedFile { file: string; status: string; added: number; removed: number }

export interface ChangeReport {
  root: string;
  comparedTo: string;
  files: ChangedFile[];
  untracked: string[];
  recentCommits: string[];
  diff: string;
  truncated: boolean;
  hint: string;
}

/**
 * Collects what changed so an assistant can explain it.
 * base: a commit/branch to compare against. Default: HEAD (uncommitted work).
 * If there are no uncommitted changes, falls back to the last commit (HEAD~1..HEAD).
 */
export async function collectChanges(root: string, opts: { base?: string; maxChars?: number } = {}): Promise<ChangeReport> {
  const abs = path.resolve(root);
  const maxChars = opts.maxChars ?? 40_000;
  try { await git(abs, ["rev-parse", "--is-inside-work-tree"]); }
  catch { throw new Error(`Not a git repository: ${abs}. Initialise git (git init) so changes can be tracked and explained.`); }

  const hasHead = await git(abs, ["rev-parse", "--verify", "HEAD"]).then(() => true, () => false);
  let range: string[];
  let comparedTo: string;
  if (opts.base) { range = [await resolveCommit(abs, opts.base)]; comparedTo = `${opts.base} → working tree`; }
  else if (!hasHead) { range = []; comparedTo = "no commits yet (showing untracked files)"; }
  else {
    const dirty = (await git(abs, ["status", "--porcelain"])).trim().length > 0;
    if (dirty) { range = ["HEAD"]; comparedTo = "HEAD → working tree (uncommitted changes)"; }
    else {
      const hasParent = await git(abs, ["rev-parse", "--verify", "HEAD~1"]).then(() => true, () => false);
      range = hasParent ? ["HEAD~1", "HEAD"] : ["4b825dc642cb6eb9a060e54bf8d69288fbee4904", "HEAD"]; // empty tree
      comparedTo = hasParent ? "last commit (HEAD~1 → HEAD)" : "first commit";
    }
  }

  const files: ChangedFile[] = [];
  let diff = "";
  if (range.length) {
    const numstat = await git(abs, [...DIFF, "--numstat", ...range]);
    const status = await git(abs, [...DIFF, "--name-status", ...range]);
    const statusMap = new Map<string, string>();
    for (const line of status.split("\n").filter(Boolean)) {
      const [s, ...rest] = line.split("\t");
      statusMap.set(rest[rest.length - 1], ({ A: "added", M: "modified", D: "deleted", R: "renamed" } as Record<string, string>)[s[0]] ?? s);
    }
    for (const line of numstat.split("\n").filter(Boolean)) {
      const [a, r, ...rest] = line.split("\t");
      const file = rest.join("\t").replace(/.*=> /, "").replace(/[{}]/g, "");
      files.push({ file, status: statusMap.get(file) ?? "modified", added: Number(a) || 0, removed: Number(r) || 0 });
    }
    diff = await git(abs, [...DIFF, "--unified=3", "--no-color", ...range]);
  }

  const untracked = (await git(abs, ["ls-files", "--others", "--exclude-standard"])).split("\n").filter(Boolean);
  let untrackedPreview = "";
  for (const u of untracked.slice(0, 10)) {
    try {
      const file = await safeProjectFile(abs, u);
      const st = await fs.stat(file);
      if (st.size > 200_000) continue;
      const txt = await fs.readFile(file, "utf8");
      untrackedPreview += `\n=== new file (untracked): ${u} ===\n${txt.split("\n").slice(0, 80).join("\n")}\n`;
    } catch { /* binary or unreadable */ }
  }

  let full = diff + untrackedPreview;
  let truncated = false;
  if (full.length > maxChars) { full = full.slice(0, maxChars) + "\n... [truncated]"; truncated = true; }

  const recentCommits = hasHead ? (await git(abs, ["log", "--oneline", "-n", "5"])).split("\n").filter(Boolean) : [];

  return {
    root: abs, comparedTo, files, untracked, recentCommits, diff: full, truncated,
    hint: "Explain in terms of behaviour (what the user/app now does differently), name one concept worth learning, and give one way to check it. Use get_teaching_guide('explain') for the format.",
  };
}
