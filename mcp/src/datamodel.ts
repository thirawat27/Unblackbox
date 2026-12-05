// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
// Extracts a data model (tables, columns, relations) from SQL CREATE TABLE statements,
// Prisma schemas and Django/SQLAlchemy-style models, and renders it as a Mermaid ER diagram.
// Seeing the data model as a picture is one of the fastest ways to understand an app.

export interface Table { name: string; columns: Array<{ name: string; type: string; pk?: boolean; fk?: string }>; source: string }

const SQL_TABLE_RE = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"[]?(\w+)[`"\]]?\s*\(([\s\S]*?)\)\s*;?\s*(?=CREATE|$|`|'|"|\n\s*\n)/gi;

function splitTopLevel(body: string): string[] {
  const out: string[] = []; let depth = 0; let cur = "";
  for (const ch of body) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

export function parseSql(text: string, source: string): Table[] {
  const tables: Table[] = [];
  for (const m of text.matchAll(SQL_TABLE_RE)) {
    const t: Table = { name: m[1], columns: [], source };
    for (const def of splitTopLevel(m[2])) {
      const fkTable = def.match(/FOREIGN\s+KEY\s*\((\w+)\)\s*REFERENCES\s+(\w+)/i);
      if (fkTable) { const c = t.columns.find((c) => c.name === fkTable[1]); if (c) c.fk = fkTable[2]; continue; }
      if (/^(PRIMARY|UNIQUE|CONSTRAINT|CHECK|INDEX|KEY)\b/i.test(def)) continue;
      const col = def.match(/^[`"[]?(\w+)[`"\]]?\s+(\w+)/);
      if (!col) continue;
      const ref = def.match(/REFERENCES\s+[`"[]?(\w+)/i);
      t.columns.push({ name: col[1], type: col[2].toLowerCase(), pk: /PRIMARY\s+KEY/i.test(def) || undefined, fk: ref?.[1] });
    }
    if (t.columns.length) tables.push(t);
  }
  return tables;
}

export function parsePrisma(text: string, source: string): Table[] {
  const tables: Table[] = [];
  const modelNames = new Set([...text.matchAll(/^model\s+(\w+)/gm)].map((m) => m[1]));
  for (const m of text.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
    const t: Table = { name: m[1], columns: [], source };
    for (const line of m[2].split("\n")) {
      const f = line.trim().match(/^(\w+)\s+(\w+)(\[\])?(\?)?(.*)$/);
      if (!f || f[1].startsWith("@@")) continue;
      if (modelNames.has(f[2])) {
        // relation field: record the FK on the side that holds `fields: [...]`
        const fields = f[5].match(/fields:\s*\[(\w+)/);
        if (fields) { const c = t.columns.find((c) => c.name === fields[1]); if (c) c.fk = f[2]; else t.columns.push({ name: fields[1], type: "fk", fk: f[2] }); }
        continue;
      }
      const existing = t.columns.find((c) => c.name === f[1]);
      if (existing) { existing.type = f[2].toLowerCase(); continue; }
      t.columns.push({ name: f[1], type: f[2].toLowerCase(), pk: /@id\b/.test(f[5]) || undefined });
    }
    tables.push(t);
  }
  return tables;
}

export function parsePythonModels(text: string, source: string): Table[] {
  const tables: Table[] = [];
  for (const m of text.matchAll(/^class\s+(\w+)\((?:[\w.]*Model|Base|SQLModel)[^)]*\):\s*\n((?:[ \t]+.*\n?|\s*\n)+)/gm)) {
    const t: Table = { name: m[1], columns: [], source };
    for (const line of m[2].split("\n")) {
      const dj = line.match(/^\s+(\w+)\s*=\s*models\.(\w+)\(\s*['"]?(\w+)?/);
      const sa = line.match(/^\s+(\w+)(?:\s*:\s*[^=]+)?\s*=\s*(?:Column|mapped_column)\(\s*(\w+)?(.*)/);
      if (dj) t.columns.push({ name: dj[1], type: dj[2].replace(/Field$/, "").toLowerCase(), fk: /ForeignKey|OneToOne/.test(dj[2]) ? dj[3] : undefined });
      else if (sa) { const fk = sa[3].match(/ForeignKey\(\s*['"](\w+)/); t.columns.push({ name: sa[1], type: (sa[2] ?? "col").toLowerCase(), pk: /primary_key\s*=\s*True/.test(sa[3]) || undefined, fk: fk?.[1] }); }
    }
    if (t.columns.length) tables.push(t);
  }
  return tables;
}

export function erMermaid(tables: Table[]): string {
  if (!tables.length) return "";
  const names = new Map(tables.map((t) => [t.name.toLowerCase(), t.name]));
  const lines = ["erDiagram"];
  for (const t of tables) {
    lines.push(`  ${t.name} {`);
    for (const c of t.columns.slice(0, 12)) lines.push(`    ${c.type.replace(/[^\w]/g, "") || "col"} ${c.name}${c.pk ? " PK" : c.fk ? " FK" : ""}`);
    if (t.columns.length > 12) lines.push(`    more ${t.columns.length - 12}_more_columns`);
    lines.push("  }");
  }
  for (const t of tables) for (const c of t.columns) {
    if (!c.fk) continue;
    const target = names.get(c.fk.split(".")[0].toLowerCase()) ?? names.get(c.fk.toLowerCase().replace(/s$/, ""));
    if (target) lines.push(`  ${target} ||--o{ ${t.name} : "${c.name}"`);
  }
  return lines.join("\n");
}
