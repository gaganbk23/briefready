import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeReply } from "../lib/analyzeReply";
import { analyzeRequest } from "../lib/analyzeRequest";
import { freezeQuestionList } from "../lib/questionSnapshot";
import { generateClientQuestions } from "../lib/clientQuestions";
import { generateProjectBrief } from "../lib/projectBrief";
import { initialState, load, save } from "../lib/storage";
import type { ClientReply, ReplyAnalysisResult, ReplyRequirement } from "../types/briefready";

const now = () => new Date("2026-12-01T00:00:00Z");
const generated = generateClientQuestions(analyzeRequest("Hello there, how are you doing today?"));
const choices = [{ optionLabel: "A" as const, optionValue: "Yes" }, { optionLabel: "B" as const, optionValue: "No" }];
const list = freezeQuestionList(generated.map((q, i) => i < 2 ? { ...q, answerMode: "choice_other" as const, answerOptions: choices, allowOther: true } : q));
const reply = (text: string): ClientReply => ({ id: "R1", text, snapshotId: list.id, createdAt: "t", updatedAt: "t", status: "ready" });
const original = (request: string) => analyzeRequest(request, { now });
const PLAIN = original("We need a new website with a home page.");

const BUCKETS = ["newRequirements", "changes", "reaffirmed", "newExclusions", "uncertain"] as const;
const items = (r: ReplyAnalysisResult): ReplyRequirement[] => [...BUCKETS.flatMap(b => r[b]), ...r.conflicts.flatMap(c => c.replyRequirements)];
const run = (text: string, analysis = PLAIN) => {
  const result = analyzeReply(reply(text), list, analysis, { now });
  // Every run: quotations come from the reply, never the request.
  for (const e of [...result.evidence, ...items(result).flatMap(i => i.evidence)]) {
    assert.deepEqual([e.source, e.replyId, text.slice(e.start, e.end)], ["reply", "R1", e.text]);
  }
  for (const u of result.unclassified) assert.equal(text.slice(u.start, u.end), u.text);
  for (const c of result.conflicts) for (const q of c.originalEvidence) {
    assert.deepEqual([q.source, analysis.request.slice(q.start, q.end)], ["request", q.text]);
  }
  return result;
};
const show = (list: readonly ReplyRequirement[]) => list.map(i => `${i.decisionId}:${i.evidence[0].text}`);
const has = (list: readonly ReplyRequirement[], decision: string, words: RegExp) =>
  assert.ok(list.some(i => i.decisionId === decision && words.test(i.evidence[0].text)), `${decision} ${words} not in ${show(list).join(" | ")}`);
const inConflict = (r: ReplyAnalysisResult) => r.conflicts.flatMap(c => c.replyRequirements);

test("1, 2: a new feature and a new page", () => {
  const r = run("We now need online payments. Please add a testimonials page.");
  has(r.newRequirements, "pages_features", /online payments/);
  has(r.newRequirements, "pages_features", /testimonials page/);
  assert.deepEqual(r.newRequirements[0]!.relatedRequirementIds, []);
});
test("3: a new goal", () => has(run("Our goal is now to sell cakes online.").newRequirements, "goal", /sell cakes/));
test("B: asking for what was ruled out is a change to that exclusion", () => {
  const before = original("We need a new website. No online payments for now.");
  const r = run("We now want online payments.", before);
  has(r.changes, "pages_features", /online payments/);
  assert.equal(before.requirements.find(q => q.id === r.changes[0]!.relatedRequirementIds[0])!.type, "exclusion");
});
test("4, D: a changed deadline is a conflict that keeps both", () => {
  const before = original("We need a new website. Launch by 15 January.");
  const r = run("We actually need it by 10 January.", before);
  has(inConflict(r), "deadline", /10 January/);
  assert.match(r.conflicts[0]!.originalEvidence[0]!.text, /15 January/);
  has(run("The launch must still be by 15th Jan.", before).reaffirmed, "deadline", /15th Jan/);
});
test("5: a changed budget", () => {
  const before = original("We need a new website. Our budget is ₹40,000.");
  const r = run("Actually, the budget is ₹50,000.", before);
  has(inConflict(r), "budget", /50,000/);
  assert.match(r.conflicts[0]!.originalEvidence[0]!.text, /40,000/);
  has(run("The budget is ₹40,000.", before).reaffirmed, "budget", /40,000/);
});
test("6: a changed responsibility", () => {
  const before = original("We need a new website. You will provide the photos.");
  const swapped = run("I will now provide the photos.", before);
  has(swapped.changes, "responsibilities", /provide the photos/);
  assert.equal(swapped.reaffirmed.length, 0);
  has(run("You will provide the photos.", before).reaffirmed, "responsibilities", /photos/);
});
test("7, E, 11: a removal or negative instruction is an exclusion", () => {
  const before = original("We need a new website with a blog page and a contact form.");
  const r = run("We no longer need the blog. Do not include a login.", before);
  has(r.newExclusions, "pages_features", /blog/);
  has(r.newExclusions, "pages_features", /login/);
  assert.equal(r.newExclusions.find(i => /blog/.test(i.evidence[0].text))!.relatedRequirementIds.length, 1);
  assert.equal(r.newRequirements.length, 0);
});
test("8, C: a repeated requirement is reaffirmed, not added again", () => {
  const before = original("We need a new website. Include a contact form.");
  for (const text of ["The contact form must remain.", "We still want the contact form.", "Keep the contact form."]) {
    const r = run(text, before);
    has(r.reaffirmed, "pages_features", /contact form/);
    assert.equal(r.newRequirements.length + r.changes.length, 0, text);
  }
});
test("9: a reply that contradicts itself keeps both sides", () => {
  const r = run("We need online payments. We do not need online payments.");
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0]!.replyRequirements.length, 2);
  assert.equal(r.newRequirements.length + r.newExclusions.length, 0);
});
test("10: hedged wording is never a definite proposal", () => {
  for (const text of ["Maybe we should add online payments.", "We might need a mobile application later."]) {
    const r = run(text);
    assert.ok(r.uncertain.length >= 1, text);
    assert.equal(items(r).length, r.uncertain.length, text);
  }
});
test("12: questions are not requirements", () => {
  for (const text of ["Can you add a blog?", "Is a blog included?", "Should we have online payments?"]) {
    const r = run(text);
    assert.equal(items(r).length, r.uncertain.length, text);
    assert.ok(r.uncertain.length + r.unclassified.length >= 1, text);
  }
});
test("13: numbered answers are not analysed; rejected ones keep their words", () => {
  const r = run("1: We also need a blog\n2 Other: add online payments\n99. Please add a testimonials page.");
  assert.equal(r.numberedAnswers.validAnswers.length, 2);
  assert.deepEqual(items(r).map(i => i.decisionId).filter(d => d === "pages_features").length, 1);
  has(r.newRequirements, "pages_features", /testimonials/);
  assert.equal(items(run("1B, 2A")).length, 0);
  assert.equal(run("1D, 88A").unclassified.length, 0);
});
test("14, 15: several statements, with the rest preserved", () => {
  const text = "1B. We now need online payments and a customer dashboard. My cousin likes purple elephants! Do not include a login.";
  const r = run(text);
  has(r.newRequirements, "pages_features", /online payments/);
  has(r.newRequirements, "pages_features", /dashboard/);
  has(r.newExclusions, "pages_features", /login/);
  assert.deepEqual(r.unclassified.map(u => u.text), ["My cousin likes purple elephants!"]);
});
test("16, 17, 18: positions index the reply, with CRLF and curly quotes", () => {
  const text = "Héllo 🎉\r\n\r\nWe don’t need the blog.\r\nActually, the budget is ₹50,000.";
  const r = run(text);
  has(r.newExclusions, "pages_features", /don’t need the blog/);
  has(r.newRequirements, "budget", /₹50,000/);
  const [first] = r.newExclusions;
  assert.equal(first!.evidence[0].start, text.indexOf("don’t"));
});
test("19: nothing to relate to means no reference is invented", () => {
  const r = run("The contact form must remain.");
  assert.equal(r.reaffirmed.length, 0);
  assert.deepEqual(r.uncertain.map(u => u.relatedRequirementIds), [[]]);
  const none = analyzeReply(reply("We need online payments."), list, null, { now });
  assert.equal(none.newRequirements.length, 0);
  assert.equal(none.uncertain.length, 1);
  assert.match(none.warnings.join(), /compared/);
});
test("20: empty free text gives empty results", () => {
  for (const text of ["", "1B, 2A"]) {
    const r = run(text);
    assert.deepEqual([items(r).length, r.unclassified.length, r.evidence.length], [0, 0, 0]);
  }
});
test("21: Unicode and quoted lines", () => {
  const r = run("> We need a blog.\n✨ ¿Café? ✨\n₹₹₹ — ñandú");
  assert.equal(items(r).length, 0);
  assert.ok(r.unclassified.some(u => u.reason.startsWith("Quoted")));
});
test("maintenance periods are not mistaken for deadlines", () => {
  const r = run("We also need 3 months of support after launch.", original("We need a new website. Launch by 15 January."));
  has(r.newRequirements, "maintenance", /3 months/);
  assert.equal(r.conflicts.length, 0);
});
test("new acceptance condition", () => has(run("The site must load on mobile before we approve it.").newRequirements, "definition_of_done", /approve/));
test("22, 23: deterministic, and the request, brief and reply are unchanged", () => {
  const request = "We need a new website. Launch by 15 January. Include a contact form.";
  const analysis = original(request), projectBrief = generateProjectBrief(analysis);
  const input = Object.freeze(reply("We need it by 10 January and no contact form. Add online payments."));
  const before = JSON.stringify([analysis, projectBrief, input, list]);
  const first = analyzeReply(input, list, analysis, { now });
  assert.deepEqual(analyzeReply(input, list, analysis, { now }), first);
  assert.equal(JSON.stringify([analysis, projectBrief, input, list]), before);
  const store = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
  save({ ...initialState, request, analysis, projectBrief, step: 4, reached: 4, frozenLists: [list], replyAnalyses: [first] });
  assert.deepEqual(load().replyAnalyses, JSON.parse(JSON.stringify([first])));
  assert.deepEqual(load().projectBrief, projectBrief);
});
