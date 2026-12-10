// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
// Safe writes to .unblackbox/: one writer at a time per project, and no half-written files.
import { promises as fs } from "node:fs";
import path from "node:path";

const queues = new Map<string, Promise<unknown>>();

/** Runs fn after every earlier write to the same project has finished. Clients send tool calls in parallel, and
 *  each write reads a file, changes it and saves it back: without a queue the last one erases the others. */
export function withLock<T>(root: string, fn: () => Promise<T>): Promise<T> {
  const key = path.resolve(root);
  const run = (queues.get(key) ?? Promise.resolve()).then(fn);
  const settled = run.then(() => {}, () => {}); // a failed write must not block the next one
  queues.set(key, settled);
  void settled.then(() => { if (queues.get(key) === settled) queues.delete(key); });
  return run;
}

/** Writes to a temporary file, then renames it into place, so a crash or a concurrent reader never sees half a file. */
export async function writeAtomic(file: string, text: string): Promise<void> {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    await fs.writeFile(tmp, text, "utf8");
    for (let attempt = 0; ; attempt++) {
      try { await fs.rename(tmp, file); return; } catch (e) {
        // Windows refuses the rename while an editor, antivirus or reader has the file open for a moment.
        const busy = ["EPERM", "EACCES", "EBUSY"].includes((e as NodeJS.ErrnoException).code ?? "");
        if (!busy || attempt >= 5) throw e;
        await new Promise((r) => setTimeout(r, 20 * 2 ** attempt));
      }
    }
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => { /* best effort */ });
    throw e;
  }
}

/** Before a save replaces a file that is not valid JSON (e.g. a hand edit with a typo), keeps a copy next to it. */
export async function backupIfBroken(file: string): Promise<void> {
  const text = await fs.readFile(file, "utf8").catch(() => null);
  if (text === null) return;
  try { JSON.parse(text); } catch {
    const { dir, name, ext } = path.parse(file);
    await fs.copyFile(file, path.join(dir, `${name}.broken-${new Date().toISOString().replace(/[:.]/g, "-")}${ext}`));
  }
}
