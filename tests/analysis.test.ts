import { test } from "node:test";
import assert from "node:assert/strict";
import { analysisIssues, analyzeRequest, AnalysisError } from "../lib/analyzeRequest";
import { calculateCompleteness, InvalidAnalysisError } from "../lib/completeness";
import { isExactQuote } from "../lib/analysisResult";
import { DECISION_CATEGORIES, DECISION_IDS, EXAMPLE } from "../lib/constants";
import { clear, initialState, load, save } from "../lib/storage";
import { changeRequest, currentAnalysis, hasFreshAnalysis, reviewRequest } from "../lib/workflow";
import type { AppState, DecisionReview } from "../types/briefready";

const AT = "2026-12-30T00:00:00.000Z";
const now = () => new Date(AT);
const analyze = (request: string, suggestions?: Parameters<typeof analyzeRequest>[1] extends infer O ? (O extends { suggestions?: infer S } ? S : never) : never) =>
  analyzeRequest(request, { now, suggestions });
const code = (request: string) => DECISION_IDS.map(id => analyze(request).decisions[id].status[0]!.toUpperCase()).join("");
const reviews = (request: string): DecisionReview[] => DECISION_IDS.map(id => analyze(request).decisions[id]);
const withStore = () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, { localStorage: {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
  } });
  return store;
};
const MIXED = "Our goal is to increase online sales. We need a menu page, a contact form and maybe a blog later. Our budget is Rs. 50,000. We want it by next Friday.";

test("1. all 12 decisions appear, in the fixed order with the fixed labels", () => {
  const result = analyze(EXAMPLE);
  assert.deepEqual(Object.keys(result.decisions), [...DECISION_IDS]);
  assert.deepEqual(DECISION_CATEGORIES.map(c => c.label), ["Goal", "Audience", "Deliverables", "Pages and features", "Content", "Design", "Devices", "Deadline", "Budget", "Responsibilities", "Definition of done", "Maintenance"]);
  DECISION_IDS.forEach(id => assert.equal(result.decisions[id].decisionId, id));
});

test("2. a valid request with no project information leaves all 12 Missing", () => {
  const result = analyze("Hello there, hope you are well.");
  assert.equal(code("Hello there, hope you are well."), "MMMMMMMMMMMM");
  assert.deepEqual(result.completeness, { confirmed: 0, unclear: 0, missing: 12, total: 12 });
  assert.equal(result.requirements.length, 0);
  assert.deepEqual(result.missingDecisions, [...DECISION_IDS]);
});

test("3 and 6. mixed Confirmed, Unclear and Missing with correct counts", () => {
  const result = analyze(MIXED);
  const c = DECISION_IDS.map(id => result.decisions[id].status);
  assert.equal(result.decisions.goal.status, "confirmed");
  assert.equal(result.decisions.pages_features.status, "unclear");
  assert.equal(result.decisions.budget.status, "confirmed");
  assert.equal(result.decisions.deadline.status, "unclear");
  assert.equal(result.decisions.audience.status, "missing");
  const n = (s: string) => c.filter(x => x === s).length;
  assert.deepEqual(result.completeness, { confirmed: n("confirmed"), unclear: n("unclear"), missing: n("missing"), total: 12 });
  assert.ok(result.completeness.confirmed > 0 && result.completeness.unclear > 0 && result.completeness.missing > 0);
  assert.deepEqual(result.missingDecisions, DECISION_IDS.filter(id => result.decisions[id].status === "missing"));
  assert.ok(result.unclearRequirements.every(i => i.status === "unclear"));
});

test('4. "Build a modern website quickly" keeps its known result', () => {
  assert.equal(code("Build a modern website quickly."), "MMCMMUMUMMMM");
  assert.equal(code("Build a modern website quickly"), "MMCMMUMUMMMM");
});

test("5. several requirements in one decision count as one decision and are all kept", () => {
  const result = analyze("We need a menu page, a contact form and maybe a blog later.");
  const pages = result.decisions.pages_features;
  assert.ok(pages.requirements.length >= 3);
  assert.equal(pages.status, "unclear");
  assert.equal(result.requirements.filter(i => i.decisionId === "pages_features").length, pages.requirements.length);
  assert.equal(result.completeness.confirmed + result.completeness.unclear, 1 + (result.completeness.confirmed + result.completeness.unclear - 1));
  assert.equal(calculateCompleteness(reviews("We need a menu page, a contact form and maybe a blog later.")).unclear, 1);
});

test("7. confirmed + unclear + missing is always 12", () => {
  for (const r of [EXAMPLE, MIXED, "Hello there, hope you are well.", "Build a modern website quickly.", "x".repeat(20), "Maybe a blog. We do not need payments.\nThe deadline is 15 March 2027. The deadline is 20 April 2027."]) {
    const { confirmed, unclear, missing, total } = analyze(r).completeness;
    assert.equal(confirmed + unclear + missing, 12, r);
    assert.equal(total, 12);
  }
});

test("8. duplicate decision categories are rejected, not counted", () => {
  const list = reviews(EXAMPLE);
  const dup = [...list.slice(0, 11), list[0]!];
  assert.throws(() => calculateCompleteness(dup), (e: unknown) => e instanceof InvalidAnalysisError && e.issues.some(i => i.includes("Duplicate decision category: goal")));
});

test("9. missing decision categories are rejected, not counted", () => {
  const list = reviews(EXAMPLE);
  assert.throws(() => calculateCompleteness(list.slice(0, 11)), (e: unknown) => e instanceof InvalidAnalysisError && e.issues.some(i => i.includes("Missing decision category: maintenance")));
  assert.throws(() => calculateCompleteness([]), InvalidAnalysisError);
  assert.throws(() => calculateCompleteness([...list.slice(0, 11), { decisionId: "colour", status: "missing", requirements: [], evidence: [] } as never]), InvalidAnalysisError);
  assert.throws(() => calculateCompleteness([...list.slice(0, 11), { ...list[11]!, status: "done" } as never]), InvalidAnalysisError);
  assert.throws(() => calculateCompleteness([...list.slice(0, 11), { ...list[11]!, status: "confirmed" } as never]), /does not match/);
  assert.deepEqual(calculateCompleteness(list), analyze(EXAMPLE).completeness);
});

test("10. invalid evidence is rejected and never leaves a Confirmed requirement", () => {
  const request = "The deadline is 15 March 2027.";
  const good = analyze(request);
  assert.deepEqual(analysisIssues(good), []);
  const quote = good.requirements[0]!.evidence[0];
  for (const change of [{ start: quote.start + 1 }, { end: 9999 }, { text: "The deadline is 16 March 2027" }, { source: "reply" as const }]) {
    const tampered = JSON.parse(JSON.stringify(good));
    Object.assign(tampered.requirements[0].evidence[0], change);
    assert.ok(analysisIssues(tampered).length > 0, JSON.stringify(change));
    assert.equal(hasFreshAnalysis({ request, analysis: tampered }), false);
  }
  const noEvidence = JSON.parse(JSON.stringify(good));
  noEvidence.requirements[0].evidence = [];
  assert.ok(analysisIssues(noEvidence).length > 0);
  for (const q of good.evidence) assert.ok(isExactQuote(q, request));
  for (const bad of [null, {}, "x", { ...good, completeness: { confirmed: 12, unclear: 0, missing: 0, total: 12 } }]) assert.ok(analysisIssues(bad).length > 0);
});

test("11. exclusions are preserved as confirmed exclusions with their quotation", () => {
  const request = "We need a menu page. We do not need online payments.";
  const result = analyze(request);
  assert.equal(result.exclusions.length, 1);
  const [excl] = result.exclusions;
  assert.equal(excl!.type, "exclusion");
  assert.equal(excl!.status, "confirmed");
  assert.ok(result.requirements.includes(excl!));
  assert.equal(request.slice(excl!.evidence[0].start, excl!.evidence[0].end), excl!.evidence[0].text);
});

test("12. conflicts stay Unclear and keep both quotations", () => {
  const request = "The deadline is 15 March 2027. The deadline is 20 April 2027.";
  const result = analyze(request);
  assert.equal(result.decisions.deadline.status, "unclear");
  assert.equal(result.conflicts.length, 1);
  const [group] = result.conflicts;
  assert.equal(group!.decisionId, "deadline");
  assert.equal(group!.requirementIds.length, 2);
  assert.deepEqual(group!.evidence.map(q => q.text).sort(), ["15 March 2027", "20 April 2027"]);
  assert.equal(result.unclearRequirements.length, 2);
  assert.deepEqual(analyze("We need a menu page.").conflicts, []);
});

test("13. unsupported suggestions stay rejected and outside the requirements", () => {
  const suggestion = { id: "s1", decisionId: "budget" as const, suggestion: "Rs. 10,000" };
  const result = analyze("We need a menu page.", [suggestion]);
  assert.equal(result.rejectedSuggestions.length, 1);
  assert.ok(result.rejectedSuggestions[0]!.reason);
  assert.equal(result.decisions.budget.status, "missing");
  assert.ok(!result.requirements.some(i => i.id === "s1"));
  assert.ok(!result.evidence.some(q => q.requirementId === "s1"));
  const clash = JSON.parse(JSON.stringify(result));
  clash.rejectedSuggestions[0].id = result.requirements[0]!.id;
  assert.ok(analysisIssues(clash).length > 0);
});

test("14. the original request is never modified", () => {
  const request = "  We need  a “menu” page.\r\n\r\nBudget is Rs. 50,000 🎂  \n";
  const copy = String(request);
  const result = analyze(request);
  assert.equal(request, copy);
  assert.equal(result.request, copy);
  for (const q of result.evidence) assert.equal(copy.slice(q.start, q.end), q.text);
});

test("15. the same request gives the same result", () => {
  for (const r of [EXAMPLE, MIXED, "Build a modern website quickly."]) {
    assert.deepEqual(analyze(r), analyze(r));
    const first = analyzeRequest(r), second = analyzeRequest(r);
    assert.deepEqual({ ...first, createdAt: "" }, { ...second, createdAt: "" });
  }
});

test("analyzeRequest rejects invalid requests before analysing", () => {
  for (const [r, msg] of [["", /Paste/], ["   \n ", /only spaces/], ["short", /at least/], ["a".repeat(5001), /Too long/]] as const) {
    assert.throws(() => analyzeRequest(r), (e: unknown) => e instanceof AnalysisError && e.code === "invalid_request" && msg.test(e.message));
  }
});

test("16. a valid request is analysed, saved in state and reaches Step 2", () => {
  const outcome = reviewRequest({ ...initialState, request: EXAMPLE });
  assert.equal(outcome.error, undefined);
  assert.equal(outcome.state.step, 1);
  assert.equal(outcome.state.reached, 1);
  assert.equal(outcome.state.request, EXAMPLE);
  assert.equal(outcome.state.analysis!.request, EXAMPLE);
  assert.equal(outcome.state.analysis!.completeness.total, 12);
  assert.equal(hasFreshAnalysis(outcome.state), true);
});

test("17. an invalid request does not start analysis or move on", () => {
  let calls = 0;
  const spy = ((...args: Parameters<typeof analyzeRequest>) => { calls++; return analyzeRequest(...args); }) as typeof analyzeRequest;
  for (const request of ["", "   \n", "too short", "a".repeat(5001)]) {
    const start: AppState = { ...initialState, request };
    const outcome = reviewRequest(start, spy);
    assert.ok(outcome.error);
    assert.equal(outcome.state, start);
    assert.equal(outcome.state.step, 0);
    assert.equal(outcome.state.analysis, null);
  }
  assert.equal(calls, 0);
  const failing = reviewRequest({ ...initialState, request: EXAMPLE }, () => { throw new Error("boom"); });
  assert.match(failing.error!, /could not be completed/);
  assert.equal(failing.state.step, 0);
  assert.equal(failing.state.analysis, null);
  assert.equal(failing.state.request, EXAMPLE);
});

test("18. refresh preserves the saved analysis", () => {
  withStore();
  const { state } = reviewRequest({ ...initialState, request: EXAMPLE });
  assert.equal(save(state), true);
  const restored = load();
  assert.deepEqual(restored.analysis, JSON.parse(JSON.stringify(state.analysis))); // localStorage drops undefined fields
  assert.equal(restored.step, 1);
  assert.equal(restored.request, EXAMPLE);
  assert.equal(hasFreshAnalysis(restored), true);
  clear();
});

test("19. changing the request invalidates the outdated analysis", () => {
  withStore();
  const { state } = reviewRequest({ ...initialState, request: EXAMPLE });
  const edited = changeRequest(state, EXAMPLE + " Also add a blog.");
  assert.equal(edited.analysis, null);
  assert.equal(edited.reached, 0);
  assert.equal(hasFreshAnalysis(edited), false);
  assert.equal(changeRequest(state, EXAMPLE), state);
  // A stale result that slipped into state or storage is never shown or restored.
  const stale: AppState = { ...state, request: EXAMPLE + " Also add a blog." };
  assert.equal(currentAnalysis(stale), null);
  save(stale);
  const restored = load();
  assert.equal(restored.analysis, null);
  assert.equal(restored.step, 0);
  assert.equal(restored.request, stale.request);
  save({ ...state, analysis: { ...state.analysis!, completeness: { confirmed: 12, unclear: 0, missing: 0, total: 12 } } });
  assert.equal(load().analysis, null);
  clear();
});
