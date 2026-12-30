import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRequest } from "../lib/analyzeRequest";
import { applyAcceptedChanges, buildBrief } from "../lib/apply";
import { checklistProgress, generateDeliverablesChecklist, setCompletion } from "../lib/checklist";
import { checklistFor, syncDeliverablesChecklist } from "../lib/checklistSync";
import { initialState, load, save } from "../lib/storage";
import type { AppliedChange, AppState, ProposedChange, ReviewStatus } from "../types/briefready";

const request = "I need a website with a contact form and a blog page.";
const analysis = analyzeRequest(request), base = buildBrief(analysis);
const original = generateDeliverablesChecklist(base, analysis.requirements);
const target = original.find(i => /contact form/i.test(i.requirement))!;
const done = setCompletion([], target, true);

const make = (id: string, text: string, extra: Partial<ProposedChange> = {}): ProposedChange => ({
  id, replyId: "R1", decisionId: target.decisionId, requirementIds: [], changeType: "new_requirement", previousValue: "", proposedValue: text,
  previousStatus: "missing", proposedStatus: "confirmed", originalEvidence: [], answers: [], explanation: "", conflict: null,
  reviewStatus: "pending", createdAt: "t", replyEvidence: [{ id: `${id}e`, replyId: "R1", source: "reply", text, start: 0, end: text.length }], ...extra });
const add = make("N", "a product gallery");
const change = make("U", "a contact form with file attachments", { changeType: "updated_requirement", requirementIds: [target.requirementId] });
const remove = make("X", "No contact form", { changeType: "removed_requirement", requirementIds: [target.requirementId] });

function apply(changes: ProposedChange[], status: ReviewStatus = "accepted") {
  const r = applyAcceptedChanges(base, changes.map(c => ({ id: c.id, change: c, status, blocker: null })));
  const applications: AppliedChange[] = r.applied.map(p => ({ id: p.id, requestRef: base.requestRef, appliedAt: "2026-12-30T00:00:00Z", change: p.change }));
  return { brief: r.brief, applications, out: syncDeliverablesChecklist(original, r.brief, applications, done) };
}

test("adds new work as pending, once, without mutating input", () => {
  const before = JSON.stringify(original);
  const { brief, applications, out } = apply([add]);
  const item = out.items.at(-1)!;
  assert.deepEqual([item.requirement, item.completed, item.fromReply, item.requirementId], ["a product gallery", false, true, "R1-N"]);
  assert.equal(out.items.find(i => i.id === target.id)!.completed, true);
  assert.deepEqual(syncDeliverablesChecklist(original, brief, [...applications, ...applications], done), out);
  assert.equal(JSON.stringify(original), before);
});

test("changed work is reset and the completed version archived", () => {
  const { out } = apply([change, add]);
  assert.deepEqual([out.archived.length, out.archived[0]!.reason, out.archived[0]!.completed, out.archived[0]!.requirementId], [1, "replaced", true, target.requirementId]);
  assert.equal(out.items.find(i => i.requirementId === "R1-U")!.completed, false);
  assert.equal(out.items.length, original.length + 1);
});

test("removed work is archived and leaves the percentage", () => {
  const { out } = apply([remove]);
  assert.equal(out.items.length, original.length - 1);
  assert.deepEqual([out.archived[0]!.reason, out.archived[0]!.completed, out.archived[0]!.archivedProposalId], ["removed", true, "X"]);
  assert.equal(checklistProgress(out.items).completed, 0);
  assert.equal(checklistProgress([]).percent, 0);
});

test("unapplied, conflicting and untraceable changes have no effect", () => {
  for (const status of ["pending", "rejected", "needs_clarification"] as const) assert.equal(apply([add, change], status).out.items.length, original.length);
  assert.equal(apply([make("C", "x", { conflict: "y" }), make("E", "z", { replyEvidence: [] })]).out.items.length, original.length);
  assert.equal(syncDeliverablesChecklist([], base, []).items.length, 0);
});

test("a missing entry is reported while the others still sync", () => {
  const { brief, applications } = apply([add, make("M", "a sitemap")]);
  const broken = { ...brief, sections: brief.sections.map(s => ({ ...s, confirmed: s.confirmed.filter(e => e.requirementId !== "R1-M") })) };
  const out = syncDeliverablesChecklist(original, broken, applications);
  assert.deepEqual([out.failures, out.items.length], [["a sitemap"], original.length + 1]);
});

test("survives a refresh with ticks and notes intact", () => {
  const store = new Map<string, string>();
  globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as Storage;
  const { brief, applications } = apply([change]);
  const state: AppState = { ...initialState, request, analysis, projectBrief: brief, applications, checklist: done, step: 2, reached: 5,
    addedByUs: [{ id: "n", kind: "note", text: "ours", createdAt: "t", updatedAt: "t", requestRef: base.requestRef }] };
  save(state);
  assert.deepEqual(checklistFor(load()), checklistFor(state));
  assert.deepEqual([load().addedByUs, load().checklist], [state.addedByUs, done]);
});
