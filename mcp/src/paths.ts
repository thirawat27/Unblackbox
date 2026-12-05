// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
// Keeps every file a tool reads inside the project folder it was given.
import { promises as fs } from "node:fs";
import path from "node:path";

const toPosix = (p: string) => p.split(path.sep).join("/");
const isInside = (root: string, target: string) => {
  const r = path.relative(root, target);
  return r === "" || (!r.startsWith("..") && !path.isAbsolute(r));
};

/** Turns a user-supplied file (relative or absolute) into a project-relative POSIX path,
 *  or throws if it points outside the project root. */
export function projectRelative(root: string, file: string): string {
  const abs = path.resolve(root);
  const target = path.resolve(abs, file);
  if (!isInside(abs, target)) throw new Error(`Path is outside the project: ${file}`);
  return toPosix(path.relative(abs, target));
}

/** Like projectRelative, then also follows symlinks so a link cannot lead outside the project.
 *  Returns the absolute path that is safe to read. */
export async function safeProjectFile(root: string, file: string): Promise<string> {
  const abs = path.resolve(root);
  const target = path.join(abs, projectRelative(abs, file));
  const [realRoot, realTarget] = await Promise.all([fs.realpath(abs), fs.realpath(target)]);
  if (!isInside(realRoot, realTarget)) throw new Error(`Path is outside the project: ${file}`);
  return realTarget;
}
