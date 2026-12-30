import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRequest } from "../lib/analyzeRequest";
import { DECISION_CATEGORIES, EXAMPLE } from "../lib/constants";
import { buildEvidenceView, MISSING_TEXT, type EvidenceView } from "../lib/evidenceView";
import { initialState } from "../lib/storage";
import { reviewRequest } from "../lib/workflow";
import type { AppState } from "../types/briefready";

const at = () => new Date("2026-12-30T00:00:00.000Z");
const stateFor = (request: string): AppState => ({ ...initialState, request, step: 1, reached: 1, analysis: analyzeRequest(request, { now: at }) });
const ready = (state: AppState) => {
  const view = buildEvidenceView(state);
  assert.equal(view.kind, "ready");
  return view as Extract<EvidenceView, { kind: "ready" }>;
};
const MIXED = "Our goal is to increase online sales.\nWe need a menu page, a contact form and maybe a blog later.\nWe do not need online payments.\nThe deadline is 15 March 2027. The deadline is 20 April 2027.";

test("all 12 decisions appear once, in the fixed order", () => {
  for (const request of [EXAMPLE, MIXED, "Hello there, hope you are well."]) {
    const { cards } = ready(stateFor(request));
    assert.deepEqual(cards.map(c => c.label), DECISION_CATEGORIES.map(c => c.label));
    assert.deepEqual(cards.map(c => c.number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  }
});

test("statuses and counts come from the analysis and add up to 12", () => {
  const state = stateFor(MIXED);
  const view = ready(state);
  const a = state.analysis!;
  view.cards.forEach(c => assert.equal(c.status, a.decisions[c.id as keyof typeof a.decisions].status));
  assert.deepEqual(view.summary, a.completeness);
  assert.equal(view.summary.confirmed + view.summary.unclear + view.summary.missing, 12);
  for (const s of ["confirmed", "unclear", "missing"] as const) assert.equal(view.cards.filter(c => c.status === s).length, view.summary[s]);
});

test("original text is unchanged, including line breaks and punctuation", () => {
  const request = "  We need a “menu” page.\r\n\r\nBudget is Rs. 50,000!  \n";
  assert.equal(ready(stateFor(request)).request, request);
});

test("missing decisions say so and invent nothing", () => {
  const { cards } = ready(stateFor("Hello there, hope you are well."));
  for (const c of cards) {
    assert.equal(c.status, "missing");
    assert.equal(c.explanation, MISSING_TEXT);
    assert.equal(c.requirementCount, 0);
    assert.equal(c.quoteCount, 0);
    assert.deepEqual(c.requirements, []);
  }
});

test("requirements keep their quotations, exclusion labels, warnings and conflicts", () => {
  const request = MIXED;
  const { cards } = ready(stateFor(request));
  const by = (id: string) => cards.find(c => c.id === id)!;
  const pages = by("pages_features");
  assert.ok(pages.requirementCount >= 3);
  assert.equal(pages.quoteCount, pages.requirements.reduce((n, r) => n + r.quotes.length, 0));
  for (const r of cards.flatMap(c => c.requirements)) for (const q of r.quotes) assert.equal(request.slice(q.start, q.end), q.text);
  assert.ok(pages.requirements.some(r => r.kind === "exclusion" && r.status === "confirmed"));
  assert.ok(pages.requirements.some(r => r.kind === "requirement" && r.status === "unclear" && r.warning));
  const deadline = by("deadline");
  assert.equal(deadline.status, "unclear");
  assert.equal(deadline.quoteCount, 2);
  assert.deepEqual(deadline.requirements.map(r => r.conflicts), [["20 April 2027"], ["15 March 2027"]]);
  assert.ok(deadline.explanation.length > 0);
  assert.ok(by("goal").requirements.every(r => r.status === "confirmed" && r.warning === undefined && r.conflicts.length === 0));
});

test("unavailable: no analysis, outdated, incomplete or invalid results are handled safely", () => {
  const good = stateFor(EXAMPLE);
  const reason = (s: unknown) => { const v = buildEvidenceView(s as AppState); return v.kind === "unavailable" ? v.reason : v.kind; };
  assert.equal(reason({ ...good, analysis: null }), "no_analysis");
  assert.equal(reason({ ...good, request: EXAMPLE + " More." }), "outdated");
  assert.equal(reason({ ...good, analysis: { ...good.analysis!, completeness: { confirmed: 12, unclear: 0, missing: 0, total: 12 } } }), "invalid");
  assert.equal(reason({ ...good, analysis: { ...good.analysis!, decisions: undefined } }), "invalid");
  assert.equal(reason({ ...good, analysis: { request: EXAMPLE } }), "invalid");
  assert.equal(reason({ ...good, analysis: { ...good.analysis!, completeness: undefined } }), "invalid");
  const tampered = JSON.parse(JSON.stringify(good));
  tampered.analysis.evidence = undefined;
  assert.equal(reason(tampered), "invalid");
  const noQuote = JSON.parse(JSON.stringify(good));
  noQuote.analysis.requirements[0].evidence[0].start += 1;
  assert.equal(reason(noQuote), "invalid");
  const v = buildEvidenceView({ ...good, analysis: null });
  assert.ok(v.kind === "unavailable" && /Request/.test(v.message));
});

test("a request with an empty evidence collection still renders", () => {
  const state = stateFor("Hello there, hope you are well.");
  assert.equal(state.analysis!.evidence.length, 0);
  assert.equal(ready(state).summary.missing, 12);
});

test("full journey: Review Request result renders at Step 2", () => {
  const { state } = reviewRequest({ ...initialState, request: EXAMPLE });
  assert.equal(state.step, 1);
  assert.equal(ready(state).request, EXAMPLE);
});
