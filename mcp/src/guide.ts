// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GUIDES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "guides");

export type Mode = "overview" | "map" | "explain" | "quiz" | "journal" | "levels" | "pedagogy" | "visuals" | "path";

function read(rel: string): string {
  try { return readFileSync(path.join(GUIDES, rel), "utf8"); }
  catch { return `(guide file ${rel} missing; reinstall unblackbox-mcp)`; }
}

function skillBody(): string {
  return read("SKILL.md").replace(/^---[\s\S]*?---\s*/, "");
}

function section(body: string, heading: string): string {
  const start = body.indexOf(heading);
  if (start < 0) return "";
  const rest = body.slice(start + heading.length);
  const next = rest.search(/\n### |\n## /);
  return heading + (next < 0 ? rest : rest.slice(0, next));
}

export function getGuide(mode: Mode): string {
  const body = skillBody();
  const core = [section(body, "## Why this exists"), section(body, "## Language and tone"), section(body, "## First: gauge the comprehension level")].join("\n\n");
  switch (mode) {
    case "overview": return body;
    case "map": return [core, section(body, "## How people learn"), section(body, "### 1. System map"), read("references/system-map.md"), read("references/visuals.md")].join("\n\n");
    case "explain": return [core, section(body, "## How people learn"), section(body, "### 2. Explain-as-you-go")].join("\n\n");
    case "quiz": return [core, section(body, "## How people learn"), section(body, "### 3. Quiz"), read("references/quiz-design.md")].join("\n\n");
    case "journal": return [section(body, "### 4. Learning journal"), read("references/journal-format.md")].join("\n\n");
    case "levels": return read("references/comprehension-levels.md");
    case "pedagogy": return read("references/pedagogy.md");
    case "visuals": return read("references/visuals.md");
    case "path": return [core, section(body, "## Learning goal and depth"), section(body, "### 5. Learning path"), read("references/learning-path.md"), read("references/quiz-design.md")].join("\n\n");
  }
}
