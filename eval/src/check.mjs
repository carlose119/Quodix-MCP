// Checks the committed corpus against questions.yaml and quotes.yaml, without using the sources.
import { readdir, readFile } from "node:fs/promises";
import { parse } from "yaml";
import { contains, corpusDir, evalDir, extractUnits } from "./extract.mjs";

const load = async (name) => parse(await readFile(evalDir + name, "utf8"));
const { unreadable, questions } = await load("questions.yaml");
const { quotes } = await load("quotes.yaml");
const errors = [];
const expect = (ok, message) => ok || errors.push(message);

const files = (await readdir(corpusDir, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll("\\", "/").slice(corpusDir.replaceAll("\\", "/").length));

const units = new Map();
for (const path of files) {
  const reason = unreadable.find((u) => u.path === path)?.reason;
  try {
    const text = await extractUnits(path);
    units.set(path, text);
    const empty = !text.join("").trim();
    expect(empty === (reason === "no_text"), `${path}: unexpected ${empty ? "missing" : "readable"} text`);
  } catch (error) {
    const expected = { encrypted: "PasswordException", corrupt: "InvalidPDFException" }[reason];
    expect(error.name === expected, `${path}: ${error.name}: ${error.message}`);
  }
}
for (const { path } of unreadable) expect(files.includes(path), `${path}: missing file`);

for (const { id, evidence = [], answerable, only_in_unreadable: hidden } of questions) {
  expect(answerable === evidence.length > 0, `${id}: answerable does not match its evidence`);
  if (hidden) expect(unreadable.some((u) => u.path === hidden), `${id}: ${hidden} is not marked unreadable`);
  for (const { path, quote, pages, lines } of evidence) {
    const at = pages ?? lines;
    const text = at ? at.map((n) => units.get(path)[n - 1]) : units.get(path);
    const found = pages?.length === 2 && !text.every((t) => contains(t, quote))
      ? contains(text.join("\n").replace(/Documento ficticio|Página \d+ de \d+/g, ""), quote)
      : text.every((t) => contains(t, quote));
    expect(found, `${id}: quote not found at ${path} ${at ?? ""}`);
  }
}

for (const { id, path, quote, expected } of quotes) {
  const text = units.get(path).join("\n").replace(/Documento ficticio|Página \d+ de \d+/g, "");
  const actual = text.includes(quote) ? "exact" : contains(text, quote) ? "normalized" : "not_found";
  expect(expected.includes(actual), `${id}: expected ${expected}, got ${actual}`);
}

const count = (list, test) => list.filter(test).length;
console.log(`${files.length} files (${unreadable.length} unreadable)`);
console.log(`${questions.length} questions: ${count(questions, (q) => q.profile === "legal")} legal, ${count(questions, (q) => q.profile === "technical")} technical, ${count(questions, (q) => !q.answerable)} without answer, ${count(questions, (q) => q.split === "final")} held out`);
console.log(`${quotes.length} quotes: ${count(quotes, (q) => q.expected.includes("not_found"))} altered`);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK");
