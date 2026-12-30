import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRequest } from "../lib/analyzeRequest";
import { generateProjectBrief } from "../lib/projectBrief";
import { categoryNotes, editFor, needsReview, putNote, removeNote, saveSection, sectionFields } from "../lib/briefEdits";
import { initialState, load, save } from "../lib/storage";
import { changeRequest, openStep, reviewRequest } from "../lib/workflow";

const REQUEST = "Our goal is to increase online sales. We need a menu page and maybe a blog later. Our budget is Rs. 50,000.";
const brief = generateProjectBrief(analyzeRequest(REQUEST));
const section = brief.sections.find(s => s.confirmed.length)!;
const fields = () => sectionFields(section, [], brief.requestRef);
const edited = () => saveSection([], fields().map((f, i) => i ? f : { ...f, value: "Our rewording" })).notes;

test("an edit is stored separately; evidence and positions are untouched", () => {
  const before = JSON.stringify(brief);
  const notes = edited();
  assert.equal(notes.length, 1);
  assert.equal(notes[0]!.kind, "edit");
  assert.equal(editFor(notes, section.confirmed[0]!)!.text, "Our rewording");
  assert.equal(JSON.stringify(brief), before);
});
test("empty or unchanged input is rejected", () => {
  assert.ok(saveSection([], fields()).error);
  assert.ok(saveSection([], fields().map(f => ({ ...f, value: " " }))).error);
});
test("notes on unclear and missing decisions; edit and delete touch one note", () => {
  let notes = edited();
  for (const status of ["unclear", "missing"] as const) {
    const target = brief.sections.find(s => s.status === status)!;
    notes = saveSection(notes, sectionFields(target, notes, brief.requestRef).map(f => f.key === "note" ? { ...f, value: `Ask (${status})` } : f)).notes;
    assert.equal(categoryNotes(notes, target.decisionId).length, 1);
    assert.equal(target.status, status);
  }
  const [first, second] = notes;
  const changed = putNote(notes, { ...second!, text: "New" }, second!.id, "2027-01-01T00:00:00.000Z");
  assert.equal(changed[0], first);
  assert.equal(changed[1]!.createdAt, second!.createdAt);
  assert.equal(removeNote(changed, second!.id).length, 2);
});
test("survives refresh, then is flagged after the request changes", () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });
  const state = { ...openStep(reviewRequest({ ...initialState, request: REQUEST }).state, 2), addedByUs: edited() };
  save(state);
  assert.deepEqual(load().addedByUs, state.addedByUs);
  const next = openStep(reviewRequest(changeRequest(load(), "We need a gallery page for our bakery website.")).state, 2);
  assert.deepEqual(next.addedByUs, state.addedByUs);
  assert.ok(needsReview(next.addedByUs![0]!, next.projectBrief!));
  assert.ok(next.projectBrief!.sections.every(s => s.confirmed.every(e => !editFor(next.addedByUs!, e))));
});
