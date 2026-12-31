import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { parse as parseYaml } from "yaml";
import * as z from "zod";
import { openDataDir } from "./data.ts";
import { loadProject, projectFile, UserError, type Project } from "./project.ts";
import { search, type Evidence } from "./search.ts";
import { Store } from "./store.ts";
import { print, warn } from "./terminal.ts";
import { findQuote, verifyQuote } from "./verify.ts";

const text = z.string("must be text").trim().min(1, "must not be empty");
const fields = "must have fields";
const questionsSchema = z.object({
  questions: z.array(z.object({
    id: z.union([text, z.number()], "must be text").optional(),
    profile: text.optional(),
    question: text,
    evidence: z.array(z.object({ path: text, quote: text }, fields), "must be a list").default([]),
  }, fields), "must be a list").min(1, "must not be empty"),
}, '"questions" must be a list');

interface Question {
  id: string;
  profile?: string;
  question: string;
  /** Empty when the documents do not answer the question. */
  evidence: { path: string; quote: string }[];
}

interface Result extends Question {
  found: boolean;
  level: Evidence;
}

const MAX_PROBLEMS = 5;

function describeProblem({ path, message }: { path: PropertyKey[]; message: string }): string {
  const [list, question, field, item, itemField] = path;
  if (list === undefined) return message;
  if (question === undefined) return `"questions" ${message}`;
  const place = `Question ${Number(question) + 1}${item === undefined ? "" : `, evidence ${Number(item) + 1}`}`;
  const name = item === undefined ? field : itemField;
  return name === undefined ? `${place} ${message}` : `${place}: "${String(name)}" ${message}`;
}

function readQuestions(project: Project, file: string): Question[] {
  let content: string;
  try {
    content = readFileSync(file, "utf8");
  } catch (error) {
    throw new UserError(`Could not read ${file}: ${(error as Error).message}`);
  }
  let data: unknown;
  try {
    data = parseYaml(content);
  } catch (error) {
    throw new UserError(`${file} is not valid YAML: ${(error as Error).message}`);
  }
  const { data: valid, error } = questionsSchema.safeParse(data);
  if (error) {
    const more = error.issues.length - MAX_PROBLEMS;
    throw new UserError([
      `${file} is not valid:`,
      ...error.issues.slice(0, MAX_PROBLEMS).map(describeProblem),
      ...(more > 0 ? [`And ${more} more problems`] : []),
    ].join("\n"));
  }
  const ignored = new Set((data as { questions: object[] }).questions.flatMap(Object.keys)
    .filter((field) => !["id", "profile", "question", "evidence"].includes(field)));
  if (ignored.size) warn(`Ignored fields: ${[...ignored].join(", ")}`);
  return valid.questions.map(({ id, evidence, ...question }, index) => ({
    ...question,
    id: String(id ?? index + 1),
    evidence: evidence.map(({ path, quote }) => ({ path: projectFile(project, project.root, path), quote })),
  }));
}

/** Wrong evidence would look like a miss of the search. */
async function checkEvidence(project: Project, store: Store, questions: Question[]): Promise<void> {
  const problems: string[] = [];
  for (const { id, evidence } of questions) {
    for (const { path, quote } of evidence) {
      try {
        const { status } = await verifyQuote(project, store, quote, path);
        if (status === "not_found") problems.push(`Question ${id}: not in ${path}: ${quote}`);
      } catch (error) {
        if (!(error instanceof UserError)) throw error;
        problems.push(`Question ${id}: ${error.message}`);
      }
    }
  }
  if (problems.length) {
    throw new UserError(["Nothing was measured, because the expected evidence is wrong:", ...problems].join("\n"));
  }
}

const share = (count: number, total: number): string => `${count} of ${total} (${Math.round((100 * count) / total)}%)`;

function describeResults(title: string, results: Result[], rated: boolean): string {
  const answered = results.filter(({ evidence }) => evidence.length);
  const unanswered = results.filter(({ evidence }) => !evidence.length);
  const ids = (list: Result[]) => list.map(({ id }) => id).join(", ");

  const missed = answered.filter(({ found }) => !found);
  const lines = [title, `  Evidence found: ${answered.length
    ? share(answered.length - missed.length, answered.length) + (missed.length ? `. Not found: ${ids(missed)}` : "")
    : "no questions with an answer"}`];
  if (rated) {
    const count = (list: Result[], total: number) => share(list.length, total) + (list.length ? `: ${ids(list)}` : "");
    const falseAlarms = answered.filter(({ level }) => level !== "strong");
    const undetected = unanswered.filter(({ level }) => level === "strong");
    lines.push(
      `  False alarms, with an answer but rated weak or none: ${
        answered.length ? count(falseAlarms, answered.length) : "no questions with an answer"}`,
      `  Undetected, without an answer but rated strong: ${
        unanswered.length ? count(undetected, unanswered.length) : "no questions without an answer"}`,
    );
  }
  return `${lines.join("\n")}\n`;
}

function describeTimes(times: number[]): string {
  if (!times.length) return "Search time: not measured. The first search is excluded, because it loads the models";
  const sorted = times.toSorted((a, b) => a - b);
  const percentile = (p: number) => Math.round(sorted[Math.ceil((p / 100) * sorted.length) - 1]!);
  return `Search time: p50 ${percentile(50)} ms, p95 ${percentile(95)} ms`;
}

export async function runEval(args: string[]): Promise<void> {
  const { positionals } = parseArgs({ args, allowPositionals: true });
  const [file] = positionals;
  if (file === undefined || positionals.length > 1) {
    throw new UserError("Use one file with questions. Example: quodix eval questions.yaml");
  }
  const project = loadProject(process.cwd());
  const questions = readQuestions(project, file);
  const store = new Store(openDataDir(project.root));
  try {
    if (!store.coverage().indexed) throw new UserError('No documents are indexed. Run "quodix sync" first.');
    await checkEvidence(project, store, questions);
    const { pending } = store.coverage();
    if (pending) warn(`${pending} documents can only be found by exact words until "quodix sync" finishes.`);

    const results: Result[] = [];
    const times: number[] = [];
    const allWarnings = new Set<string>();
    for (const question of questions) {
      const start = performance.now();
      const { evidence: level, results: hits, warnings } = await search(store, question.question, project.retrieval);
      times.push(performance.now() - start);
      warnings.forEach((warning) => allWarnings.add(warning));
      const found = question.evidence.every(({ path, quote }) =>
        hits.some((hit) => hit.path === path && [...hit.section, hit.text].some((text) => findQuote(text.normalize("NFC"), quote).length)));
      results.push({ ...question, found, level });
    }

    const rated = results.every(({ level }) => level !== "unrated");
    print(describeResults("All questions", results, rated));
    const profiles = new Set(results.map(({ profile }) => profile));
    if (profiles.size > 1) {
      for (const profile of profiles) {
        print(describeResults(profile ?? "No profile", results.filter((result) => result.profile === profile), rated));
      }
    }
    if (!rated) print("The evidence was not rated, so false alarms and undetected questions were not measured.");
    print(describeTimes(times.slice(1)));
    allWarnings.forEach((warning) => warn(warning));
  } finally {
    store.close();
  }
}
