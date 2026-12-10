#!/usr/bin/env node
// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { scanProject } from "./scan.js";
import { collectChanges } from "./git.js";
import { exportStudyGuide, getProfile, logLearning, recordQuiz, recordTeachback, saveLearningPath, saveSystemMap, setLevel, setPreferences, STAGES } from "./journal.js";
import { dependencyGraph, explainDependencies, findRisks, findRoutes, findSymbol, gitHistory, listEnvVars, outlineFile, readingOrder } from "./explore.js";
import { explainTerm } from "./glossary.js";
import { getGuide, type Mode } from "./guide.js";
import { withLock } from "./store.js";
import { followAction } from "./follow.js";
import { startHere } from "./start.js";
import { saveSystems } from "./systems.js";
import { buildLearningMap, saveVisual } from "./visuals.js";
import { readFileSync } from "node:fs";

// Single source of truth for the version: package.json (dist/index.js -> ../package.json).
const VERSION: string = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

const server = new McpServer(
  { name: "unblackbox", version: VERSION },
  {
    instructions:
      "Unblackbox helps people who build software with AI actually understand their system. " +
      "Use it when the user doesn't understand their code, wants a project tour, asks what changed, wants a quiz, or wants to track learning. " +
      "Workflow: call start_here first. It returns the app as a few systems (members, orders, payments...), how well the user understands each one, what changed since they learned it, and the best next step. " +
      "Each system says how sure that is: read what checkFirst points at, then call save_systems so the right names are remembered. " +
      "To explain what happens when someone does something, call follow_action: it lists every step in order across files, and in check the lines it was not certain about. " +
      "get_teaching_guide gives the method for a mode. Read the key files yourself and teach with their real code. " +
      "Explain systems first and files last, one idea per reply, and end with a short numbered menu so the user can answer with a number or just 'next'. " +
      "Drill down with scan_project, explain_changes, find_routes, outline_file, find_symbol, dependency_graph, list_env_vars, explain_dependencies, find_risks, git_history and reading_order; " +
      "define jargon with explain_term; save diagrams with save_visual. " +
      "Log what you taught with log_learning and quiz outcomes with record_quiz_result. " +
      "To teach in depth: each concept climbs a ladder (what → how → why → transfer → make); end each step with one check question, wait for the answer, " +
      "record it with record_quiz_result and its stage, and move on only when it passes. Build a learning path from the project with save_learning_path; " +
      "get_learning_profile returns its next step. When an answer is wrong, name the wrong mental model behind it and pass it as misconception; " +
      "pass the learner's confidence rating too, so calibration shows whether they tend to be overconfident. Reply in the user's language.",
  },
);

const pathArg = z.string().describe("Absolute path to the project root");
const languageArg = z.enum(["en", "th"]).optional().describe("Language of the flowchart labels: th when the user writes Thai (default en)");
const stageArg = z.enum(STAGES).optional().describe("Depth-ladder stage this check tested: what, how (mechanism in the real code), why (design and trade-offs), transfer (the general principle on a new case), make (they wrote or fixed code). A pass raises the concept's depth.");
const misconceptionArg = z.string().optional().describe("The wrong mental model this answer revealed, in a short phrase, e.g. 'thinks the browser checks the password'. Stored on the concept until fixed; get_learning_profile lists open ones so the next warm-up can target them.");
const fixedMisconceptionArg = z.string().optional().describe("An open misconception (same text as stored) that this answer shows is now fixed; removes it.");
const json = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
const fail = (e: unknown) => ({ content: [{ type: "text" as const, text: `Error: ${e instanceof Error ? e.message : String(e)}` }], isError: true });

// What each tool does to the user's files, so a client can decide when to ask first. All four hints are always set.
// No tool uses the network, so openWorldHint is false everywhere. The tests check that READ tools really write nothing.
/** Only reads. */
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
/** Adds to the learning journal. Every entry stays in journal.md, so nothing is lost, but calling twice records twice. */
const RECORD = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
/** Rebuilds a file generated from the journal. Calling again gives the same file. */
const REBUILD = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
/** Replaces saved content whose old version is not kept, and also adds a journal entry. */
const REPLACE_AND_RECORD = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };
/** Replaces saved content whose old version is not kept. Calling again with the same input changes nothing more. */
const REPLACE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };

const wrap = <T,>(fn: () => Promise<T>) => fn().then(json, fail);
/** For tools that write: one at a time per project, then the learning map is rebuilt. */
const record = <T,>(root: string, fn: () => Promise<T>) => wrap(() => withLock(root, async () => { const r = await fn(); await buildLearningMap(root); return r; }));

server.registerTool("start_here", {
  title: "Start here: the app as systems, and what to learn next",
  description: "Call this first in any session about understanding a project. One call returns: the app as a few plain-named systems (members, products, orders, payments...) with what each does, keeps and asks the others for; a simple flowchart of them; how well the user understands each one (new / seen / understood / recheck); how sure each system is, why, and which files to check first; which systems changed since the user learned them; and the single best next step plus a short menu. Replaces calling get_learning_profile and scan_project separately to begin.",
  inputSchema: { path: pathArg, language: languageArg }, annotations: READ,
}, async ({ path, language }) => wrap(() => startHere(path, language)));

server.registerTool("follow_action", {
  title: "Follow one action from click to result",
  description: "Follows one thing a person does through the whole codebase, in the order it runs: the page that sends it, the login check, the code that handles it, the data it reads and saves, outside services it calls, and every place it can stop with the message the person would see. Returns steps with system and file:line, a standard flowchart (start, steps, yes/no checks, saved data, end), what can go wrong, a warning when data is saved before an outside service answers, and check: the exact lines it could not follow with certainty. Use it for 'what happens when I click X', 'how does login work', and to find which system an error message comes from. Without action, lists the actions it found.",
  inputSchema: { path: pathArg, action: z.string().optional().describe("'POST /api/orders', plain English words such as 'place an order' or 'login', or a function name for apps without web addresses"), language: languageArg }, annotations: READ,
}, async ({ path, action, language }) => wrap(() => followAction(path, action, language)));

server.registerTool("save_systems", {
  title: "Remember the right systems",
  description: "Call this once you have read the code and know what the app's systems really are. Keeps the confirmed names, jobs and groupings in .unblackbox/systems.json, so start_here, follow_action and the learning map use them from then on instead of guessing, and point out files that appear later. Use the user's own words for names. Only list what you confirmed: to confirm or rename one, pass was with the name start_here gave; list files only to move files or folders into it. Entries with the same system are updated; systems you leave out stay as they are.",
  inputSchema: {
    path: pathArg,
    systems: z.array(z.object({
      name: z.string().min(1).describe("The name to use from now on, in the user's language, e.g. 'Orders' or 'คำสั่งซื้อ'"),
      was: z.string().optional().describe("The name start_here gave this system, when confirming or renaming it"),
      does: z.string().optional().describe("What it does for people, in one plain line"),
      files: z.array(z.string()).optional().describe("Files or folders to move into this system, relative to the project root. Needed for a system start_here did not find"),
      behindTheScenes: z.boolean().optional().describe("true for set-up, database or helper code that users never notice; it is left out of the progress count"),
    })).min(1).max(20),
  },
  annotations: REPLACE,
}, async ({ path, systems }) => record(path, () => saveSystems(path, systems)));

server.registerTool("get_teaching_guide", {
  title: "Get teaching guide",
  description: "Returns Unblackbox's teaching method for a mode: 'map' (explain a system), 'explain' (explain code changes), 'quiz', 'journal', 'levels' (comprehension scale L0-L5), 'pedagogy' (learning-science principles), 'visuals' (which diagram for which idea), 'path' (teaching in depth and learning paths), or 'overview' (everything). Read it before teaching so explanations follow the method.",
  inputSchema: { mode: z.enum(["overview", "map", "explain", "quiz", "journal", "levels", "pedagogy", "visuals", "path"]) },
  annotations: READ,
}, async ({ mode }) => ({ content: [{ type: "text", text: getGuide(mode as Mode) }] }));

server.registerTool("scan_project", {
  title: "Scan project structure",
  description: "Fast structural scan of a codebase to prepare a system map: file tree, languages, detected stack (frameworks, DB, auth, payments), npm scripts, entry points, most-imported 'hub' files, largest files, likely danger zones, a Mermaid graph of imports between folders, and an ER diagram of the data model (from SQL, Prisma or ORM models). Facts only; read the key files before explaining them.",
  inputSchema: {
    path: pathArg,
    maxDepth: z.number().int().min(1).max(5).optional().describe("Folder depth for the tree (default 2)"),
  },
  annotations: READ,
}, async ({ path, maxDepth }) => {
  try { return json(await scanProject(path, { maxDepth })); } catch (e) { return fail(e); }
});

server.registerTool("explain_changes", {
  title: "Collect changes to explain",
  description: "Collects what changed in a git project so it can be explained to a learner: changed files with +/- line counts, untracked new files, recent commits, and the diff. Default compares uncommitted work to HEAD; if the tree is clean it shows the last commit. Pass 'base' (commit/branch) to compare against something else.",
  inputSchema: {
    path: pathArg,
    base: z.string().optional().describe("Commit or branch to compare the working tree against"),
    maxChars: z.number().int().min(1000).max(200000).optional().describe("Diff size cap (default 40000)"),
  },
  annotations: READ,
}, async ({ path, base, maxChars }) => {
  try { return json(await collectChanges(path, { base, maxChars })); } catch (e) { return fail(e); }
});

server.registerTool("get_learning_profile", {
  title: "Get learning profile",
  description: "Reads the project's learning journal (.unblackbox/): current comprehension level, preferred detail (short/normal/detailed; short is the default), concepts learned with mastery 0-5, concepts due for review (spaced repetition; concepts with an open misconception first), open misconceptions, confidence calibration, the learning goal and path, and recent journal entries. Call at the start of a learning session.",
  inputSchema: { path: pathArg },
  annotations: READ,
}, async ({ path }) => {
  try { return json(await getProfile(path)); } catch (e) { return fail(e); }
});

server.registerTool("log_learning", {
  title: "Log a learned concept",
  description: "Records a concept that was just explained to the user into .unblackbox/journal.md and .unblackbox/concepts.json, with the files where it appears. Schedules a first review for tomorrow. Creates .unblackbox/ if missing.",
  inputSchema: {
    path: pathArg,
    concept: z.string().min(1).describe("Short concept name, e.g. 'Middleware' or 'Prisma migration'"),
    summary: z.string().min(1).describe("1-3 sentence explanation in the user's language, tied to this project"),
    files: z.array(z.string()).optional().describe("Project-relative files where the concept appears"),
    kind: z.enum(["explained", "note"]).optional(),
  },
  annotations: RECORD,
}, async (args) => record(args.path, () => logLearning(args.path, args)));

server.registerTool("record_quiz_result", {
  title: "Record quiz result",
  description: "Records whether the user answered a quiz or check question about a concept correctly. Adjusts mastery (+1 / -1, range 0-5) and schedules the next review (1, 2, 4, 7, 14, 30 days by mastery). With stage, a correct answer also raises how deep the learner has gone on this concept and advances the learning path. With confidence, tracks whether the learner's confidence matches their answers (returned as calibration: overconfident / underconfident / well calibrated). With misconception, remembers the wrong mental model the answer revealed so the next warm-up can target it; pass fixedMisconception (the same text) once a later answer shows it is gone. Call once per question after grading.",
  inputSchema: {
    path: pathArg,
    concept: z.string().min(1),
    correct: z.boolean(),
    question: z.string().optional(),
    note: z.string().optional().describe("What they got right or missed"),
    stage: stageArg,
    confidence: z.number().int().min(1).max(5).optional().describe("The learner's own confidence rating for this answer, 1-5"),
    misconception: misconceptionArg,
    fixedMisconception: fixedMisconceptionArg,
  },
  annotations: RECORD,
}, async (args) => record(args.path, () => recordQuiz(args.path, args)));

server.registerTool("set_level", {
  title: "Set comprehension level",
  description: "Stores the user's current comprehension level for this project (0 = black box ... 5 = could rebuild it; see get_teaching_guide('levels')).",
  inputSchema: { path: pathArg, level: z.number().int().min(0).max(5), note: z.string().optional() },
  annotations: RECORD,
}, async ({ path, level, note }) => record(path, () => setLevel(path, level, note)));

server.registerTool("set_preferences", {
  title: "Set reply length and learning goal",
  description: "Remembers, for this user and project, how long replies should be and what they are learning for. detail: 'short' (default): one main idea, about a minute to read, plus a numbered menu of what to open next, with the full material saved to a file. 'normal': the standard structure, kept tight. 'detailed': everything in the chat. Call when the user says things like 'shorter', 'too long', 'just the gist', 'more detail', 'explain everything'. goal: 'owner' (run and steer the app, change it through an AI) or 'programmer' (understand the code deeply and write it: go down the depth ladder, show real code, check before moving on). Give either or both.",
  inputSchema: { path: pathArg, detail: z.enum(["short", "normal", "detailed"]).optional(), goal: z.enum(["owner", "programmer"]).optional() },
  annotations: RECORD,
}, async ({ path, detail, goal }) => wrap(() => withLock(path, () => setPreferences(path, { detail, goal }))));

server.registerTool("save_learning_path", {
  title: "Save a learning path",
  description: "Saves an ordered learning path built from THIS project's code into .unblackbox/concepts.json and a readable .unblackbox/LEARNING_PATH.md. Each step teaches one concept to one depth stage (what → how → why → transfer → make) and names the check that proves it. A step completes automatically when record_quiz_result or record_teachback passes that concept at that stage or deeper. get_learning_profile returns the next step. Saving again replaces the path; progress is kept because it lives on the concepts.",
  inputSchema: {
    path: pathArg,
    goal: z.string().min(1).describe("What the learner wants, in their words, e.g. 'write and debug the shop's backend myself'"),
    target: z.string().optional().describe("Where the path ends, e.g. 'L4: maintains it alone'"),
    steps: z.array(z.object({
      concept: z.string().min(1).describe("Concept name, the same one used with log_learning / record_quiz_result"),
      stage: z.enum(STAGES),
      title: z.string().min(1).describe("What the learner will be able to do after this step"),
      why: z.string().optional().describe("Why this step comes here / why it matters for the goal"),
      files: z.array(z.string()).optional(),
      check: z.string().optional().describe("The question or task that proves the step"),
    })).min(1).max(40),
  },
  annotations: REPLACE_AND_RECORD,
}, async (args) => record(args.path, () => saveLearningPath(args.path, args)));

server.registerTool("save_system_map", {
  title: "Save the full system map",
  description: "Writes the complete system map (Markdown with Mermaid diagrams: summary, architecture, traced flow, data, where-to-change, run/debug/release, concepts, danger zones) to .unblackbox/SYSTEM_MAP.md, so the chat reply can stay short and the user can read the rest when they want. Creates .unblackbox/ if missing.",
  inputSchema: { path: pathArg, markdown: z.string().min(1), summary: z.string().optional().describe("One line for the journal") },
  annotations: REPLACE_AND_RECORD,
}, async ({ path, markdown, summary }) => wrap(() => withLock(path, () => saveSystemMap(path, markdown, summary))));

server.registerTool("save_visual", {
  title: "Save a diagram to the learning map",
  description: "Saves a Mermaid diagram (flowchart of the app or of one action, ER/data model, state machine, concept map...) with a one-line caption into .unblackbox/visuals.json and rebuilds .unblackbox/learning-map.html, a visual notebook the user can open in a browser (diagrams + concepts with mastery + journal). Same title replaces the old version. Use it for every diagram worth keeping.",
  inputSchema: {
    path: pathArg,
    title: z.string().min(1).describe("e.g. 'System overview' or 'Checkout flow'"),
    kind: z.enum(["architecture", "sequence", "data-model", "state", "concept-map", "flow", "other"]).optional(),
    mermaid: z.string().min(1).describe("Mermaid source without ``` fences"),
    caption: z.string().min(1).describe("How to read the diagram, 1-2 sentences in the user's language"),
    files: z.array(z.string()).optional(),
  },
  annotations: REPLACE,
}, async (args) => wrap(() => withLock(args.path, () => saveVisual(args.path, args))));

// ---------------------------------------------------------------- exploration tools

server.registerTool("find_routes", {
  title: "List API routes / endpoints",
  description: "Finds the app's HTTP routes (Express-style, Next.js route handlers and pages/api, FastAPI/Flask decorators, Django urls) with method, full path, file:line and guards/middleware, flags unprotected write routes, and returns a Mermaid diagram. Great for 'what can this app do' and 'which endpoints need login'.",
  inputSchema: { path: pathArg }, annotations: READ,
}, async ({ path }) => wrap(() => findRoutes(path)));

server.registerTool("outline_file", {
  title: "Outline one file",
  description: "Outline of a single file: functions, classes, types and routes with line numbers, imports/exports, which project files it imports and which import it, and its role (hub, leaf/entry, regular). Use before explaining a file.",
  inputSchema: { path: pathArg, file: z.string().describe("Project-relative file path") }, annotations: READ,
}, async ({ path, file }) => wrap(() => outlineFile(path, file)));

server.registerTool("find_symbol", {
  title: "Find where something is defined and used",
  description: "Finds the definition(s) and usages (file:line + code) of a function, variable, class or env var name across the project. Use to answer 'where is X used?' or to show the blast radius of a change.",
  inputSchema: { path: pathArg, name: z.string().describe("Identifier, e.g. createOrder or JWT_SECRET") }, annotations: READ,
}, async ({ path, name }) => wrap(() => findSymbol(path, name)));

server.registerTool("dependency_graph", {
  title: "Import graph around a file",
  description: "Mermaid graph of what a file imports and what imports it (depth 1-3), with the file highlighted. Shows what could break if the file changes.",
  inputSchema: { path: pathArg, file: z.string(), depth: z.number().int().min(1).max(3).optional() }, annotations: READ,
}, async ({ path, file, depth }) => wrap(() => dependencyGraph(path, file, depth)));

server.registerTool("list_env_vars", {
  title: "List environment variables",
  description: "Lists environment variables the code reads (process.env, import.meta.env, os.environ/getenv) with files, defaults, secret vs config, whether .env.example documents them, and warnings for secrets with hard-coded fallbacks. Useful for 'why does it break on the server?'.",
  inputSchema: { path: pathArg }, annotations: READ,
}, async ({ path }) => wrap(() => listEnvVars(path)));

server.registerTool("explain_dependencies", {
  title: "Explain installed libraries",
  description: "Lists dependencies from package.json / requirements.txt with a one-line plain-language purpose for each known library, and flags unknown ones.",
  inputSchema: { path: pathArg }, annotations: READ,
}, async ({ path }) => wrap(() => explainDependencies(path)));

server.registerTool("find_risks", {
  title: "Find risky patterns (learning hints)",
  description: "Pattern-based scan for things a learner should know about: hard-coded secrets and secret fallbacks, live API keys, SQL built from strings, eval, raw HTML injection, CORS wildcard, token in localStorage, unvalidated request data, leaked error details, debug mode, disabled TLS checks, TODO/FIXME. Each finding has file:line and why it matters. Not a security audit.",
  inputSchema: { path: pathArg }, annotations: READ,
}, async ({ path }) => wrap(() => findRisks(path)));

server.registerTool("git_history", {
  title: "Project or file history",
  description: "Recent commits (date, author, message, size), total commits, first commit date and 'hotspot' files changed most often; or the history of one file. Helps explain how the project evolved and which parts are central or fragile.",
  inputSchema: { path: pathArg, file: z.string().optional(), limit: z.number().int().min(1).max(100).optional() }, annotations: READ,
}, async ({ path, file, limit }) => wrap(() => gitHistory(path, { file, limit })));

server.registerTool("reading_order", {
  title: "Suggested reading order",
  description: "An ordered list of files to read to understand the codebase: entry points first, then what they import (shared building blocks early), then frontend files loaded by the browser. Each step says why.",
  inputSchema: { path: pathArg, max: z.number().int().min(3).max(40).optional() }, annotations: READ,
}, async ({ path, max }) => wrap(() => readingOrder(path, max)));

server.registerTool("explain_term", {
  title: "Explain a technical term",
  description: "Built-in beginner glossary (~50 terms: API, middleware, JWT, transaction, migration, CORS, webhook...) with a Thai and an English plain-language definition, an everyday analogy and related terms. Call with no term to list all.",
  inputSchema: { term: z.string().optional() }, annotations: READ,
}, async ({ term }) => json(explainTerm(term)));

// ---------------------------------------------------------------- learning tools
server.registerTool("record_teachback", {
  title: "Record a teach-back",
  description: "After asking the user to explain a concept in their own words, record their explanation and your verdict (solid / partial / misconception). Solid answers become the concept summary in their own words and raise mastery; misconceptions lower it and schedule a review tomorrow.",
  inputSchema: {
    path: pathArg, concept: z.string().min(1), explanation: z.string().min(1).describe("The user's own words"),
    verdict: z.enum(["solid", "partial", "misconception"]), feedback: z.string().optional(), stage: stageArg,
    misconception: misconceptionArg, fixedMisconception: fixedMisconceptionArg,
  },
  annotations: RECORD,
}, async (args) => record(args.path, () => recordTeachback(args.path, args)));

server.registerTool("export_study_guide", {
  title: "Export a study guide",
  description: "Compiles the learning journal, concepts (weakest first, with mastery), diagrams and a self-test checklist into .unblackbox/STUDY_GUIDE.md, a single file the user can read, print or share.",
  inputSchema: { path: pathArg },
  annotations: REBUILD,
}, async ({ path }) => wrap(() => withLock(path, () => exportStudyGuide(path))));

server.registerTool("open_learning_map", {
  title: "Rebuild the learning map",
  description: "Rebuilds .unblackbox/learning-map.html (diagrams, concepts with mastery bars, journal) and returns its path so the user can open it in a browser.",
  inputSchema: { path: pathArg },
  annotations: REBUILD,
}, async ({ path }) => wrap(() => withLock(path, async () => ({ path: await buildLearningMap(path) }))));

// Prompts: show up as slash commands in clients that support MCP prompts.
const promptText = (mode: Mode, task: string) => ({
  messages: [{ role: "user" as const, content: { type: "text" as const, text: `${task}\n\n---\nTeaching method to follow:\n\n${getGuide(mode)}` } }],
});

server.registerPrompt("tour", {
  title: "Explain how this project works",
  description: "Build a system map of the project, tuned to the user's level",
  argsSchema: { path: z.string().describe("Project root"), focus: z.string().optional().describe("Area or feature to focus on") },
}, ({ path, focus }) => promptText("map",
  `Explain how the project at ${path} works${focus ? `, focusing on: ${focus}` : ""}. Start with start_here, read the key files, trace one real flow with follow_action, then log the concepts you taught.`));

server.registerPrompt("explain-changes", {
  title: "Explain what just changed",
  description: "Turn the latest code changes into a short learning note",
  argsSchema: { path: z.string().describe("Project root"), base: z.string().optional() },
}, ({ path, base }) => promptText("explain",
  `Explain the recent changes in ${path}${base ? ` compared to ${base}` : ""} as a learning note. Use explain_changes, read surrounding code where needed, and log the main concept.`));

server.registerPrompt("quiz", {
  title: "Quiz me on my code",
  description: "3-5 questions about the user's own code, graded with feedback",
  argsSchema: { path: z.string().describe("Project root"), topic: z.string().optional() },
}, ({ path, topic }) => promptText("quiz",
  `Quiz me on the project at ${path}${topic ? ` (topic: ${topic})` : ""}. Check get_learning_profile for due/weak concepts first. Ask the questions, then wait for my answers before grading.`));

server.registerPrompt("review", {
  title: "What have I learned?",
  description: "Summarise the learning journal and suggest what to study next",
  argsSchema: { path: z.string().describe("Project root") },
}, ({ path }) => promptText("journal",
  `Summarise what I've learned about ${path} from get_learning_profile: level, strong and weak concepts, what's due for review, and the single best next step. Offer a 1-question warm-up on a due concept; if it has an open misconception, aim the question at that wrong idea.`));

server.registerPrompt("learn", {
  title: "Learn this codebase in depth",
  description: "Follow (or build) a learning path through the project: one step deeper at a time, with a check before moving on",
  argsSchema: { path: z.string().describe("Project root"), goal: z.string().optional().describe("What you want to be able to do") },
}, ({ path, goal }) => promptText("path",
  `Teach me the project at ${path} in depth${goal ? `; my goal: ${goal}` : ""}. Start with start_here. If there is no learning path yet, build one from the real code and save it with save_learning_path, then show it briefly. Then teach the next step only, end with its check question, and wait for my answer.`));

await server.connect(new StdioServerTransport());
