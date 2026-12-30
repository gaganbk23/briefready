import { analyzeReply } from "../lib/analyzeReply";
import { generateProposedChanges } from "../lib/proposals";
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRequest } from "../lib/analyzeRequest";
import { generateProjectBrief } from "../lib/projectBrief";
import { keyOf } from "../lib/review";
import { applyReview } from "../lib/history";
import { applyAcceptedChanges, buildBrief, type Candidate } from "../lib/apply";
import { applyApproved } from "../lib/applyAction";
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

const base = buildBrief(analysis);
for (const p of [a, b, c]) Object.assign(p, { decisionId: "deliverables" });
const budget = base.sections.find(s => s.decisionId === "budget")!;
const budgetId = [...budget.confirmed, ...budget.unclear][0]!.requirementId;
const make = (...args: Parameters<typeof change>) => change(args[0], args[1], { decisionId: "deliverables", ...args[2] });
const cand = (p: ProposedChange, extra: Partial<Candidate> = {}): Candidate => ({ id: p.id, change: p, status: "accepted", blocker: null, ...extra });
const run = (...list: Candidate[]) => applyAcceptedChanges(base, list);
const section = (r: ReturnType<typeof run>, id: string) => r.brief.sections.find(s => s.decisionId === id)!;
const counts = (r: ReturnType<typeof run>) => ["confirmed", "unclear", "missing"].reduce((n, k) => n + r.brief.sections.filter(s => s.status === k).length, 0);

test("adds requirements without mutating input, and never twice", () => {
  const before = JSON.stringify([base, a, b]);
  const r = run(cand(a), cand(b));
  assert.equal(r.applied.length, 2);
  assert.equal(JSON.stringify([base, a, b]), before);
  assert.equal(counts(r), r.brief.sections.length);
  const again = applyAcceptedChanges(r.brief, [cand(a)]);
  assert.equal(again.brief, r.brief);
  assert.match(again.skipped[0]!.reason, /Already/);
});

test("ineligible proposals are skipped and the rest still apply", () => {
  const r = run(cand(a, { status: "pending" }), cand(b, { status: "rejected" }), cand(c),
    cand(make("D", "No blog"), { status: "needs_clarification" }), cand(make("E", "No blog", { replyEvidence: [] })), cand(make("F", "No blog")));
  assert.deepEqual([r.applied.map(p => p.id), r.skipped.length], [["F"], 5]);
});

for (const [type, decisionId] of [["updated_requirement", "budget"], ["changed_budget", "budget"]] as const) {
  test(`${type} replaces only its target`, () => {
    const r = run(cand(make("U", "Add a contact form", { changeType: type, decisionId, requirementIds: [budgetId] })));
    assert.deepEqual(section(r, decisionId).confirmed.concat(section(r, decisionId).unclear).map(e => e.requirementId), ["R1-U"]);
    assert.deepEqual(r.brief.sections.filter(s => s.decisionId !== decisionId), base.sections.filter(s => s.decisionId !== decisionId));
  });
}

test("exclusion, removal, reaffirmation and picked answers", () => {
  assert.equal(run(cand(make("X", "No blog", { changeType: "new_exclusion" }))).brief.exclusions.length, 1);
  const removed = run(cand(make("M", "No blog", { changeType: "removed_requirement", decisionId: "budget", requirementIds: [budgetId] })));
  assert.equal([...section(removed, "budget").confirmed, ...section(removed, "budget").unclear].length, 0);
  assert.equal(removed.brief.exclusions.length, 1);
  const kept = run(cand(make("K", "Add a contact form", { changeType: "reaffirmed", decisionId: "budget", requirementIds: [budgetId] })));
  const entry = [...section(kept, "budget").confirmed, ...section(kept, "budget").unclear][0]!;
  assert.deepEqual([entry.requirementId, entry.confirmations!.length], [budgetId, 1]);
  const picked = run(cand(make("P", "Add a photo gallery", { changeType: "client_answer",
    answers: [{ snapshotId: "S", questionId: "Q", questionNumber: 1, questionText: "Which?", optionLabel: "B", optionText: "A gallery", response: null }] })));
  const added = section(picked, "deliverables");
  assert.equal(added.confirmed.find(e => e.requirementId === "R1-P")!.picked![0]!.optionLabel, "B");
  assert.equal(added.confirmed.find(e => e.requirementId === "R1-P")!.evidence[0]!.text, "A gallery");
});

test("applying records history, keeps notes and survives a refresh", () => {
  const store = new Map<string, string>();
  globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as Storage;
  const d = make("D", "Add a photo gallery", { decisionId: "deliverables" });
  const start: AppState = { ...state, proposalSets: [{ ...state.proposalSets![0]!, proposals: [d, b] }],
    addedByUs: [{ id: "n", kind: "note", text: "ours", createdAt: "t", updatedAt: "t", requestRef: base.requestRef }] };
  const reviewed = applyReview(start, keyOf(d), "accepted");
  assert.ok("history" in reviewed);
  const accepted = { ...start, ...reviewed }, result = applyApproved(accepted);
  assert.equal(result.applied, 1);
  const done: AppState = { ...accepted, ...result.patch! };
  assert.deepEqual(done.history.map(e => e.action), ["accepted", "applied"]);
  assert.deepEqual([done.addedByUs, done.analysis, done.request], [start.addedByUs, analysis, request]);
  assert.equal(applyApproved(done).applied, 0);
  save(done);
  assert.deepEqual(load().projectBrief, done.projectBrief);
  assert.equal(load().history.length, 2);
});

test("end to end with generated proposals: deadline, budget and responsibility", () => {
  const ask = "I need a website. The budget is ₹20,000. The deadline is 10 January. We will provide the content.";
  const text = "The budget is now ₹30,000. The deadline is now 20 January. You will write the content.";
  const found = analyzeRequest(ask), generated = buildBrief(found);
  const clientReply = { id: "R9", text, snapshotId: null as unknown as string, createdAt: "t", updatedAt: "t", status: "ready" as const };
  const read = analyzeReply(clientReply, null as never, found);
  const { proposals } = generateProposedChanges(found, generated, read.numberedAnswers, read, null, text);
  const result = applyAcceptedChanges(generated, proposals.map(p => cand({ ...p, conflict: null })));
  console.log(proposals.map(p => `${p.changeType}/${p.decisionId}`).join(), JSON.stringify(result.skipped));
  assert.ok(proposals.length >= 3);
  assert.equal(result.applied.length, proposals.length);
});
