import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRequest } from "../lib/analyzeRequest";
import { applyEdit, generateAnswerOptions as options, saveQuestionEdit } from "../lib/answerOptions";
import { generateClientQuestions } from "../lib/clientQuestions";
import { generateProjectBrief } from "../lib/projectBrief";

const BARE = "Hello there, how are you doing today?";
const ask = (request: string) => { const a = analyzeRequest(request); return generateClientQuestions(a).map(q => ({ ...q, ...options(q, a) })); };
const one = (request: string, id: string) => ask(request).find(q => q.decisionId === id)!;
const values = (q: { answerOptions?: readonly { optionValue: string }[] }) => q.answerOptions!.map(o => o.optionValue);

test("content and device choices have A, B, C and Other", () => {
  for (const id of ["content", "devices"]) {
    const q = one(BARE, id);
    assert.equal(q.answerMode, "choice_other");
    assert.equal(q.allowOther, true);
    assert.deepEqual(q.answerOptions!.map(o => o.optionLabel), ["A", "B", "C"]);
  }
  assert.match(values(one(BARE, "content"))[0]!, /I will provide/);
  assert.match(values(one(BARE, "devices"))[2]!, /All of these/);
});
test("deadline, budget, design and pages without context are free text with no choices", () => {
  for (const id of ["deadline", "budget", "design", "goal"]) {
    const q = one(BARE, id);
    assert.equal(q.answerMode, "text", id);
    assert.deepEqual(q.answerOptions, []);
    assert.equal(q.allowOther, false);
  }
});
test("context: single choice, multiple selection and conflicting dates", () => {
  const single = one("We need a menu page, and maybe a blog later.", "pages_features");
  assert.equal(single.answerMode, "single");
  assert.equal(single.allowOther, false);
  const many = one("Maybe a blog. Perhaps a gallery page too.", "pages_features");
  assert.equal(many.allowsMultipleSelection, true);
  assert.match(values(many).join(), /blog.*gallery/i);
  const dates = one("The website must launch by 5 March 2027. It must be live by 20 April 2027.", "deadline");
  assert.deepEqual(values(dates), ["“by 5 March 2027”", "“by 20 April 2027”"]);
});
test("editing keeps the original, removes duplicates and validates", () => {
  const original = one(BARE, "budget");
  const { edits } = saveQuestionEdit([], original, "REQ-1", "Your budget?", ["Fixed", " fixed. ", "", "Flexible"]);
  const shown = applyEdit(original, edits, "REQ-1");
  assert.equal(shown.text, "Your budget?");
  assert.deepEqual(values(shown), ["Fixed", "Flexible"]);
  assert.equal(original.text, "What is your approximate project budget?");
  assert.equal(applyEdit(original, edits, "REQ-2"), original);
  assert.ok(saveQuestionEdit([], original, "REQ-1", " ", []).error);
  assert.ok(saveQuestionEdit([], original, "REQ-1", "Q", ["1", "2", "3", "4"]).error);
  assert.deepEqual(saveQuestionEdit(edits, original, "REQ-1", original.text, []).edits, []);
});
test("options change neither the analysis, the brief nor priorities", () => {
  const analysis = analyzeRequest("We need a menu page, and maybe a blog later.");
  const before = JSON.stringify(analysis), brief = JSON.stringify(generateProjectBrief(analysis));
  const plain = generateClientQuestions(analysis);
  for (const q of plain) saveQuestionEdit([], q, "REQ-1", "Edited", options(q, analysis).answerOptions.map(o => o.optionValue));
  assert.equal(JSON.stringify(analysis), before);
  assert.equal(JSON.stringify(generateProjectBrief(analysis)), brief);
  assert.deepEqual(ask(analysis.request).map(q => [q.id, q.priority, q.number]), plain.map(q => [q.id, q.priority, q.number]));
});
