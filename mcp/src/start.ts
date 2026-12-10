// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
// start_here: one call that tells the teacher where this person is and what to open next.
import path from "node:path";
import { symbolLines, systemsFlowchart, type Language } from "./flowchart.js";
import { suggestActions } from "./follow.js";
import { getProfile, loadConcepts, staleFiles, type Concept } from "./journal.js";
import { readPackages } from "./manifests.js";
import { mapSystems, wordsOf, type AppSystem, type SystemMap } from "./systems.js";

/** new: never explained. seen: explained, not proved. understood: proved by a check. recheck: the code changed since, or a wrong idea is open. */
export type Understanding = "new" | "seen" | "understood" | "recheck";
export interface SystemProgress { system: AppSystem; state: Understanding; concepts: string[]; changedFiles: string[]; wrongIdeas: string[] }

const cleanPath = (f: string) => f.replace(/\\/g, "/").replace(/^\.\//, "").replace(/:\d+(-\d+)?$/, "");

/** How well each system is understood, from what the journal has recorded about its files. */
export async function systemProgress(root: string, map: SystemMap): Promise<SystemProgress[]> {
  const data = await loadConcepts(root);
  const concepts = await Promise.all(Object.values(data.concepts).map(async (c) => ({ c, stale: await staleFiles(root, c) })));
  // An idea spread over three or more systems is an overview: naming a system there is not opening it, so it does not count.
  const overview = (c: Concept) => new Set(c.files.map((f) => map.systemOfFile.get(cleanPath(f))).filter((k) => map.systems.some((s) => s.key === k))).size > 2;
  return map.systems.map((system) => {
    const files = new Set(system.files);
    const name = wordsOf(system.name).join(" ");
    const mine = concepts.filter(({ c }) => !overview(c) && (c.files.length ? c.files.some((f) => files.has(cleanPath(f))) : wordsOf(c.name).join(" ").includes(name)));
    const changedFiles = [...new Set(mine.flatMap((m) => m.stale))].filter((f) => files.has(f));
    const wrongIdeas = mine.flatMap((m) => (m.c.misconceptions ?? []).map((x) => x.text));
    // proved = answered a check correctly and not lost it again
    const proved = (c: Concept) => c.correct > 0 && c.mastery > 0;
    const state: Understanding = !mine.length ? "new" : changedFiles.length || wrongIdeas.length ? "recheck" : mine.some((m) => proved(m.c)) ? "understood" : "seen";
    return { system, state, concepts: mine.map((m) => m.c.name), changedFiles, wrongIdeas };
  });
}

export interface Choice { do: string; why: string; how: string }

export async function startHere(root: string, language: Language = "en") {
  const abs = path.resolve(root);
  const map = await mapSystems(abs);
  const [profile, progress, packages] = await Promise.all([getProfile(abs, 1), systemProgress(abs, map), readPackages(abs, map.files.map((f) => f.path))]);
  const understood = progress.filter((p) => p.state === "understood").length;
  const actions = suggestActions(map, 4);
  const name = (key: string) => [...map.systems, ...map.support].find((s) => s.key === key)?.name;

  // Best next step first: repair what is wrong or out of date, then continue, then open something new.
  const choices: Choice[] = [];
  const changed = progress.find((p) => p.changedFiles.length);
  if (changed) choices.push({ do: `See what changed in ${changed.system.name}`, why: "its code changed after they learned it, so what they know may be out of date", how: `explain_changes, or read ${changed.changedFiles.join(", ")}; then log_learning again for: ${changed.concepts.join(", ")}` });
  const due = profile.dueForReview[0];
  if (due) choices.push({ do: `One quick question about "${due.name}"`, why: due.misconceptions.length ? `an open wrong idea: ${due.misconceptions[0]}` : "due for review, so it is not forgotten", how: "ask one question, wait, then record_quiz_result" });
  if (profile.path?.nextStep) choices.push({ do: `Continue the learning path: ${profile.path.nextStep.title}`, why: `step ${profile.path.nextStep.n} of ${profile.path.pathTotal}`, how: `teach ${profile.path.nextStep.concept} at stage ${profile.path.nextStep.stage}, end with its check` });
  if (!profile.hasJournal) choices.push({ do: "See the whole app in one picture", why: "first time here: the systems and how they connect come before any file", how: "use `systems` and `flowchart` from this result" });
  if (actions[0]) choices.push({ do: `Follow one thing a person does, from start to end (${actions[0]})`, why: "one real story shows how the systems work together", how: `follow_action with action "${actions[0]}"` });
  if (!profile.hasJournal) choices.push({ do: "Start the app and know where to look when it breaks", why: "running it themselves makes everything after this real", how: "use `run`, then say where errors show up" });
  for (const p of progress.filter((x) => x.state === "new" || x.state === "seen").sort((a, b) => Number(a.state === "seen") - Number(b.state === "seen"))) {
    choices.push(p.state === "new" ? { do: `Open up ${p.system.name}`, why: "not looked at yet", how: `read ${p.system.files.slice(0, 4).join(", ")}; end with log_learning listing those files` }
      : { do: `Check what stuck about ${p.system.name}`, why: "explained, but not proved yet", how: "one question about it, then record_quiz_result" });
  }
  if (map.systems.length && understood === map.systems.length) choices.push({ do: "Make a small change yourself", why: "every system is understood; changing one is the next level", how: "pick a small, safe change; let them say where it goes first" });

  const scripts = packages.find((p) => p.manifest === "package.json")?.scripts ?? {};
  const flowchart = systemsFlowchart(map, language);
  return {
    project: path.basename(abs),
    firstTime: !profile.hasJournal,
    learner: { level: profile.level?.value ?? null, detail: profile.detail, goal: profile.goal, tendsToBe: profile.calibration.tendency, lastTime: profile.recentJournal[0]?.split("\n")[0].replace(/^## /, "") ?? null },
    progress: `${understood} of ${map.systems.length} systems understood`,
    systems: progress.map(({ system: s, state, changedFiles, wrongIdeas }) => ({
      name: s.name, does: s.does || "(read its files and say it in one plain line)", understanding: state, sure: s.sure, ...(s.sure !== "checked" && { because: s.because }),
      ...(changedFiles.length && { changedSinceLearned: changedFiles }), ...(wrongIdeas.length && { wrongIdeas }),
      asks: s.asks.filter((l) => map.systems.some((x) => x.key === l.to)).map((l) => `${name(l.to)}: ${l.because}`), askedBy: s.askedBy.map(name).filter(Boolean),
      actions: s.actions.slice(0, 6), keeps: s.keeps, files: s.files.slice(0, 8), ...(s.files.length > 8 && { moreFiles: s.files.length - 8 }),
    })),
    ...(map.more.length && { smallerSystems: map.more.slice(0, 15) }),
    behindTheScenes: map.support.map((s) => ({ name: s.name, does: s.does, files: s.files.slice(0, 6) })),
    ...(map.checkFirst.length && { checkFirst: map.checkFirst }),
    flowchart, symbols: symbolLines(flowchart, language),
    ...(map.unused.length && { noPageUses: map.unused.slice(0, 8) }),
    run: Object.fromEntries(Object.entries(scripts).filter(([k]) => /^(dev|start|test|build)$/.test(k))),
    next: choices[0] ?? { do: "Explain what this project does", why: "no systems could be told apart by name", how: "scan_project, then read the entry points" },
    menu: choices.slice(1, 5),
    confidence: map.confidence,
    hint: "Answer what they asked first; `next` and `menu` are what to offer after it, in their language and without tool names. `flowchart` draws only the main links when there are many; `asks` lists them all. "
      + (map.unused.length ? "`noPageUses`: the server can do these but no page here calls them; check, and tell the owner in plain words if a feature is unfinished. " : "")
      + (map.confidence === "low" ? "Most names here rest on a single clue: read the entry points and group the parts by the job they do for people before showing them. " : "")
      + (map.systems.every((s) => s.sure === "checked") && !map.checkFirst.length ? "Every system here was confirmed by reading the code." : "`sure` says how well founded each system is (checked, likely, guess) and `because` why. Read `checkFirst` before explaining; then call save_systems once with the right names in the user's words, so this and every later session starts from what is true."),
  };
}
