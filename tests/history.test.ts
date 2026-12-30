import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRequest } from "../lib/analyzeRequest";
import { generateProjectBrief } from "../lib/projectBrief";
import { keyOf } from "../lib/review";
import { applyReopen, applyReview, filterHistory, recordOutdated, summarize } from "../lib/history";
import { initialState, load, save } from "../lib/storage";
import type { AppState, ProposedChange, ReviewStatus } from "../types/briefready";

const request = "I need a website for my bakery. The budget is ₹20,000.";
const reply = "Add a contact form. Add a photo gallery. No blog.";
const analysis = analyzeRequest(request);
const brief = generateProjectBrief(analysis);

// Hand-built proposals, so each rule is tested apart from the generator.
const change = (id: string, text: string, extra: Partial<ProposedChange> = {}): ProposedChange => ({
  id, replyId: "R1", decisionId: "features" as ProposedChange["decisionId"], requirementIds: [], changeType: "new_requirement",
  previousValue: "Not specified.", proposedValue: text, previousStatus: "missing", proposedStatus: "confirmed", originalEvidence: [],
  replyEvidence: [{ id: `${id}-e`, replyId: "R1", source: "reply", text, start: reply.indexOf(text), end: reply.indexOf(text) + text.length }],
  answers: [], explanation: "", conflict: null, reviewStatus: "pending", createdAt: "t", ...extra });

const a = change("A", "Add a contact form"), b = change("B", "Add a photo gallery"), c = change("C", "No blog", { conflict: "Confirm this." });
const state: AppState = { ...initialState, request, analysis, projectBrief: brief, step: 5, reached: 5,
  clientReplies: [{ id: "R1", text: reply, snapshotId: null as unknown as string, createdAt: "t", updatedAt: "t", status: "ready" }],
  proposalSets: [{ replyId: "R1", replyUpdatedAt: "t", requestRef: brief.requestRef!, proposals: [a, b, c], warnings: [] }] };

const at = (day: number) => () => new Date(Date.UTC(2026, 11, day));
const act = (s: AppState, p: ProposedChange, status: Exclude<ReviewStatus, "pending">, day: number, note = ""): AppState => {
  const result = applyReview(s, keyOf(p), status, note, at(day));
  assert.ok("history" in result, JSON.stringify(result));
  return { ...s, ...result };
};
const reopen = (s: AppState, p: ProposedChange, day: number): AppState => ({ ...s, ...applyReopen(s, keyOf(p), at(day)) });
const full = () => act(act(act(state, a, "accepted", 1, "ok"), b, "rejected", 2), c, "needs_clarification", 3);

test("records each action with its values, evidence, time and note", () => {
  const h = full().history;
  assert.deepEqual(h.map(e => [e.action, e.proposalId, e.previousStatus, e.newStatus]),
    [["accepted", "A", "pending", "accepted"], ["rejected", "B", "pending", "rejected"], ["needs_clarification", "C", "pending", "needs_clarification"]]);
  assert.deepEqual([h[0]!.previousValue, h[0]!.proposedValue, h[0]!.note, h[0]!.at], [a.previousValue, a.proposedValue, "ok", at(1)().toISOString()]);
  assert.deepEqual(h[0]!.replyEvidence, a.replyEvidence);
  assert.equal(h[2]!.conflict, c.conflict);
  assert.match(h[0]!.limitations[0]!, /original request/);
  assert.equal(new Set(h.map(e => e.id)).size, 3);
});

test("a changed decision appends and leaves earlier events alone", () => {
  const first = act(state, a, "accepted", 1), before = JSON.stringify(first.history);
  const done = act(reopen(first, a, 2), a, "rejected", 3);
  assert.deepEqual(done.history.map(e => e.action), ["accepted", "changed", "rejected"]);
  assert.equal(JSON.stringify(done.history.slice(0, 1)), before);
  assert.deepEqual(summarize(done.history), { actions: 3, events: 3, proposals: 1, accepted: 0, rejected: 1, clarification: 0 });
  assert.ok("error" in applyReview(done, keyOf(a), "rejected"));
});

test("filters, sorting and summary", () => {
  const h = reopen(full(), b, 4).history, before = JSON.stringify(h);
  assert.deepEqual(filterHistory(h, "all").map(e => e.action), ["changed", "needs_clarification", "rejected", "accepted"]);
  assert.equal(filterHistory(h, "all", false)[0]!.action, "accepted");
  assert.deepEqual(["accepted", "rejected", "needs_clarification", "other"].map(f => filterHistory(h, f as "other").length), [1, 1, 1, 1]);
  assert.deepEqual(summarize(h), { actions: 4, events: 4, proposals: 3, accepted: 1, rejected: 0, clarification: 1 });
  assert.equal(JSON.stringify(h), before);
});

test("outdated is recorded once, with the old snapshot", () => {
  const done = act(state, a, "accepted", 1);
  assert.equal(recordOutdated(done).length, 1);
  const changed = { ...done, proposalSets: [{ ...done.proposalSets![0]!, proposals: [{ ...a, proposedValue: "new", replyEvidence: b.replyEvidence }] }] };
  const h = recordOutdated(changed, at(5));
  assert.deepEqual([h.length, h[1]!.action, h[1]!.proposedValue], [2, "outdated", a.proposedValue]);
  assert.deepEqual(h[1]!.replyEvidence, a.replyEvidence);
  assert.equal(recordOutdated({ ...changed, history: h }, at(6)).length, 2);
  assert.equal(summarize(h).accepted, 0);
});

test("survives a refresh; brief and analysis are unchanged", () => {
  const store = new Map<string, string>();
  globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as Storage;
  const before = JSON.stringify([brief, analysis]), done = full();
  save(done);
  assert.deepEqual(load().history, done.history);
  assert.equal(JSON.stringify([done.projectBrief, done.analysis]), before);
});
