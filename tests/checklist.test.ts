import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRequest } from "../lib/analyzeRequest";
import { generateProjectBrief } from "../lib/projectBrief";
import { putNote } from "../lib/briefEdits";
import { checklistProgress as progress, generateDeliverablesChecklist as generate, setCompletion, staleCompletions } from "../lib/checklist";
import { initialState, load, save } from "../lib/storage";
import type { ChecklistCompletion } from "../types/briefready";

const REQUEST = "We need a new website with a menu page and a contact form, and maybe a blog. We do not need a gallery page. You will set up hosting.";
const build = (request: string, done: readonly ChecklistCompletion[] = []) => {
  const analysis = analyzeRequest(request);
  return generate(generateProjectBrief(analysis), analysis.requirements, done);
};
const words = (request: string) => build(request).map(i => i.requirement.toLowerCase()).join("|");
const items = build(REQUEST);
const one = setCompletion([], items[0]!, true);

test("confirmed deliverables, pages and provider tasks are listed with references", () => {
  const ids = analyzeRequest(REQUEST).requirements.filter(r => r.status === "confirmed").map(r => r.id);
  for (const category of ["deliverables", "pages_features", "responsibilities"]) assert.ok(items.some(i => i.decisionId === category), category);
  for (const i of items) {
    assert.ok(ids.includes(i.requirementId));
    assert.equal(i.id, `CHK-${i.requirementId}`);
    assert.equal(REQUEST.slice(i.evidence[0]!.start, i.evidence[0]!.end), i.requirement);
  }
});
test("unclear, missing, excluded, conflicting and client tasks are left out", () => {
  assert.doesNotMatch(words(REQUEST), /blog|gallery/);
  assert.equal(build("Our budget is Rs. 50,000 and we like blue.").length, 0);
  assert.doesNotMatch(words("We need online payments. We do not need online payments."), /payment/);
  assert.equal(build("We will provide the photos.").length, 0);
});
test("unverified entries and manual notes never become items", () => {
  const analysis = analyzeRequest(REQUEST);
  const bad = { ...analysis, requirements: analysis.requirements.map(r => ({ ...r, evidence: [{ ...r.evidence[0], text: "invented" }] })) };
  const brief = generateProjectBrief(bad as unknown as typeof analysis);
  const addedByUs = putNote([], { kind: "note", text: "Build an app", requestRef: brief.requestRef, decisionId: "deliverables" });
  assert.deepEqual(generate({ ...brief, addedByUs }, analysis.requirements), []);
});
test("no duplicate entries, even if the brief repeats one", () => {
  const analysis = analyzeRequest(REQUEST), brief = generateProjectBrief(analysis);
  const twice = { ...brief, sections: brief.sections.map(s => ({ ...s, confirmed: [...s.confirmed, ...s.confirmed] })) };
  assert.equal(generate(twice, analysis.requirements).length, items.length);
});
test("complete, reopen and progress; the brief is unchanged", () => {
  const brief = generateProjectBrief(analyzeRequest(REQUEST)), before = JSON.stringify(brief);
  const now = build(REQUEST, one);
  assert.deepEqual(now.map(i => i.completed), items.map((_, n) => n === 0));
  assert.deepEqual(progress(now), { total: items.length, completed: 1, remaining: items.length - 1, percent: Math.floor(100 / items.length) });
  assert.deepEqual(setCompletion(one, now[0]!, false), []);
  assert.equal(JSON.stringify(brief), before);
});
test("empty checklist has 0%", () => assert.deepEqual(progress([]), { total: 0, completed: 0, remaining: 0, percent: 0 }));
test("completion survives storage and keeps notes", () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
  const addedByUs = putNote([], { kind: "note", text: "Ours", requestRef: "REQ-1" });
  save({ ...initialState, request: REQUEST, analysis: analyzeRequest(REQUEST), step: 2, checklist: one, addedByUs });
  assert.deepEqual(load().checklist, one);
  assert.deepEqual(load().addedByUs, addedByUs);
  save({ ...load(), checklist: setCompletion(one, items[0]!, false) });
  assert.deepEqual(load().checklist, []);
});
test("changed requirements are flagged, not kept as completed", () => {
  const moved = build(`Hello there. ${REQUEST}`, one);
  assert.equal(moved[0]!.completed, false);
  assert.equal(moved[0]!.needsReview, true);
  const reworded = build(REQUEST, [{ ...one[0]!, quotation: "old wording" }]);
  assert.equal(reworded[0]!.needsReview, true);
  assert.equal(staleCompletions(one, build("We only need a logo designed.")).length, 1);
});
