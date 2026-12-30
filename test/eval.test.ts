import assert from "node:assert/strict";
import { readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { createProject } from "./helpers.ts";

const documents = {
  "docs/contrato.md": "# Rescisión\n\nCualquiera de las partes puede rescindir el contrato con un preaviso escrito de treinta (30) días.",
  "docs/manual.md": "# Batería\n\nEl equipo usa una batería CR2032.\nLa batería tiene una garantía de treinta (30) días.",
};

/** One result per question, so that a question about one document never finds the other. */
function createIndexed(t: TestContext) {
  const project = createProject(t, documents);
  const configure = (rerank: boolean) => project.write("quodix.config.json", JSON.stringify({
    project_name: "p", knowledge_dirs: ["docs"], retrieval: { top_k: 1, rerank },
  }));
  configure(true);
  assert.equal(project.run("sync").status, 0);
  return { ...project, configure };
}

const withoutTimes = ({ stdout, ...rest }: { status: number | null; stdout: string; stderr: string }) =>
  ({ ...rest, stdout: stdout.replace(/\d+ ms/g, "N ms") });

test("eval measures the evidence, its rating and the time, per profile", (t) => {
  const { dataDir, configure, write, run } = createIndexed(t);
  write("questions.yaml", `
unreadable: []
questions:
  - id: L-01
    profile: legal
    split: ignored
    question: ¿Con cuántos días de preaviso se puede rescindir el contrato?
    evidence:
      - path: docs/contrato.md
        quote: preaviso escrito de treinta (30) días
        section: ignored
  - id: L-02
    profile: legal
    question: ¿Con cuántos días de preaviso se puede rescindir el contrato?
    evidence: # The result has the quote, but it is another file.
      - path: docs/manual.md
        quote: treinta (30) días
  - profile: técnico
    question: ¿Qué batería usa el equipo?
    evidence:
      - path: ./docs/manual.md
        quote: |
          batería CR2032. La
          batería tiene
      - path: docs/manual.md
        quote: El equipo usa
  - id: T-02
    profile: técnico
    question: ¿Qué batería usa el equipo?
    evidence: # Only one of them is found.
      - path: docs/manual.md
        quote: batería CR2032
      - path: docs/contrato.md
        quote: preaviso escrito
  - id: T-03
    profile: técnico
    question: ¿Quién ganó el mundial de fútbol de 1986?
    evidence:
      - path: docs/manual.md
        quote: batería CR2032
      - path: docs/contrato.md
        quote: preaviso escrito
  - id: L-03
    profile: legal
    question: ¿Quién ganó el mundial de fútbol de 1986?
  - id: T-04
    profile: técnico
    question: ¿Qué batería usa el equipo?
    evidence: []
`);
  assert.deepEqual(withoutTimes(run("eval", "questions.yaml")), {
    status: 0,
    stderr: "Ignored fields: split\n",
    stdout: `All questions
  Evidence found: 2 of 5 (40%). Not found: L-02, T-02, T-03
  False alarms, with an answer but rated weak or none: 1 of 5 (20%): T-03
  Undetected, without an answer but rated strong: 1 of 2 (50%): T-04

legal
  Evidence found: 1 of 2 (50%). Not found: L-02
  False alarms, with an answer but rated weak or none: 0 of 2 (0%)
  Undetected, without an answer but rated strong: 0 of 1 (0%)

técnico
  Evidence found: 1 of 3 (33%). Not found: T-02, T-03
  False alarms, with an answer but rated weak or none: 1 of 3 (33%): T-03
  Undetected, without an answer but rated strong: 1 of 1 (100%): T-04

Search time: p50 N ms, p95 N ms
`,
  });

  configure(false);
  assert.deepEqual(withoutTimes(run("eval", "questions.yaml")), {
    status: 0,
    stderr: "Ignored fields: split\n",
    stdout: `All questions
  Evidence found: 2 of 5 (40%). Not found: L-02, T-02, T-03

legal
  Evidence found: 1 of 2 (50%). Not found: L-02

técnico
  Evidence found: 1 of 3 (33%). Not found: T-02, T-03

The evidence was not rated, so false alarms and undetected questions were not measured.
Search time: p50 N ms, p95 N ms
`,
  });
  const files = readdirSync(dataDir, { recursive: true }).map(String);
  assert.ok(files.some((file) => file.endsWith("index.db")));
  assert.deepEqual(files.filter((file) => file.includes("history")), []);
});

test("eval shows each warning once, and no time for a single question", (t) => {
  const { dataDir, write, run } = createIndexed(t);
  const missing = (name: string) => `The ${name} model has not been downloaded yet. Run "quodix sync" to download it.`;
  const question = '  - id: "a\\x9b"\n    question: ¿Qué batería usa el equipo?\n';
  write("one.yaml", `questions:\n${question}`);
  write("two.yaml", `questions:\n${question}${question}`);
  assert.deepEqual(run("eval", "one.yaml"), {
    status: 0,
    stderr: "",
    stdout: `All questions
  Evidence found: no questions with an answer
  False alarms, with an answer but rated weak or none: no questions with an answer
  Undetected, without an answer but rated strong: 1 of 1 (100%): a�

Search time: not measured. The first search is excluded, because it loads the models
`,
  });
  // Without the link to the shared models
  unlinkSync(join(dataDir, "models"));
  assert.deepEqual(withoutTimes(run("eval", "two.yaml")), {
    status: 0,
    stderr: `Only exact words were searched. ${missing("multilingual-e5-small")}\nThe evidence was not rated. ${missing("bge-reranker-v2-m3")}\n`,
    stdout: `All questions
  Evidence found: no questions with an answer

The evidence was not rated, so false alarms and undetected questions were not measured.
Search time: p50 N ms, p95 N ms
`,
  });
});

test("eval rejects wrong questions before measuring", (t) => {
  const { write, run } = createProject(t, documents);
  const rejects = (content: string, stderr: string | RegExp) => {
    write("q.yaml", content);
    const result = run("eval", "q.yaml");
    assert.deepEqual([result.status, result.stdout], [1, ""]);
    if (typeof stderr === "string") assert.equal(result.stderr, stderr);
    else assert.match(result.stderr, stderr);
  };
  run("init", "--dir", "docs");
  rejects("questions:\n  - question: a", 'No documents are indexed. Run "quodix sync" first.\n');
  run("sync");

  const usage = "Use one file with questions. Example: quodix eval questions.yaml\n";
  assert.deepEqual(run("eval"), { status: 1, stdout: "", stderr: usage });
  assert.deepEqual(run("eval", "a.yaml", "b.yaml"), { status: 1, stdout: "", stderr: usage });
  assert.match(run("eval", "missing.yaml").stderr, /^Could not read missing\.yaml: ENOENT.*\n$/);

  rejects("questions: [", /^q\.yaml is not valid YAML: /);
  rejects("", 'q.yaml is not valid:\n"questions" must be a list\n');
  rejects("questions: []", 'q.yaml is not valid:\n"questions" must not be empty\n');
  rejects(`questions:
  - id: A
  - text
  - question: " "
    profile: 3
    evidence: text
  - question: a
    evidence:
      - path: docs/manual.md
      - text
`, `q.yaml is not valid:
Question 1: "question" must be text
Question 2 must have fields
Question 3: "profile" must be text
Question 3: "question" must not be empty
Question 3: "evidence" must be a list
And 2 more problems
`);
  rejects(`questions:
  - question: a
    evidence:
      - path: docs/manual.md
      - text
`, `q.yaml is not valid:
Question 1, evidence 1: "quote" must be text
Question 1, evidence 2 must have fields
`);

  rejects(`questions:
  - id: A
    question: ¿Qué batería usa el equipo?
    evidence:
      - path: docs/manual.md
        quote: batería CR2032
      - path: docs/manual.md
        quote: batería CR2033
  - question: ¿Qué batería usa el equipo?
    evidence:
      - path: docs/otro.md
        quote: batería CR2032
      - path: docs/contrato.md
        quote: batería CR2032
      - path: docs/contrato.md
        quote: "..."
`, `Nothing was measured, because the expected evidence is wrong:
Question A: not in docs/manual.md: batería CR2033
Question 2: Not an indexed file: docs/otro.md
Question 2: not in docs/contrato.md: batería CR2032
Question 2: The quote must contain letters or numbers
`);
});
