// Copies the skill's teaching material into the MCP package so both share one source of truth.
// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved. Unblackbox Personal Use License (see LICENSE).
import { cpSync, mkdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.resolve(here, "../../skills/unblackbox");
const out = path.resolve(here, "../guides");
if (!existsSync(skill)) { console.log("skill folder not found, keeping existing guides/"); process.exit(0); }
mkdirSync(out, { recursive: true });
cpSync(path.join(skill, "SKILL.md"), path.join(out, "SKILL.md"));
cpSync(path.join(skill, "references"), path.join(out, "references"), { recursive: true });
console.log("synced guides from", skill);
