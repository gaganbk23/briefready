import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRequest } from "../lib/analyzeRequest";
import { buildEvidenceView, REJECTED_FALLBACK, type EvidenceView } from "../lib/evidenceView";
import { findSelected, rangesFor, buildSegments, toggleSelection } from "../lib/highlight";
import { initialState } from "../lib/storage";
import type { AnalysisResult, RejectedSuggestion } from "../types/briefready";

const at = () => new Date("2026-12-30T00:00:00.000Z");
const DATES = "Launch the website by 15 January. Actually, it must be live by 10 January.";
const analyse = (request: string, suggestions: RejectedSuggestion[] = []) => analyzeRequest(request, { now: at, suggestions });
const viewOf = (analysis: AnalysisResult) => {
  const view = buildEvidenceView({ ...initialState, request: analysis.request, analysis });
  assert.equal(view.kind, "ready");
  return view as Extract<EvidenceView, { kind: "ready" }>;
};
const quoted = (analysis: AnalysisResult) => viewOf(analysis).conflicts.map(c => c.statements.map(s => s.quotes.map(q => q.text).join()));
const suggestion = (id: string, reason?: string): RejectedSuggestion => ({ id, decisionId: "pages_features", suggestion: `Add ${id}`, reason });

test("one and several rejected suggestions keep their text, category and reason", () => {
  assert.deepEqual(viewOf(analyse(DATES, [suggestion("chat", "No exact supporting quotation found.")])).rejected,
    [{ id: "chat", label: "Pages and features", text: "Add chat", reason: "No exact supporting quotation found." }]);
  const many = viewOf(analyse(DATES, [suggestion("chat", "Invalid evidence positions."), suggestion("blog", "Explicitly negated requirement.")])).rejected;
  assert.deepEqual(many.map(r => r.reason), ["Invalid evidence positions.", "Explicitly negated requirement."]);
});

test("a missing or blank rejection reason is never invented beyond the stored wording", () => {
  const analysis = analyse(DATES, [suggestion("chat")]);
  // The analysis supplies its own default reason, which is shown as it is.
  assert.equal(viewOf(analysis).rejected[0]!.reason, analysis.rejectedSuggestions[0]!.reason);
  for (const reason of [undefined, "  "]) {
    assert.equal(viewOf({ ...analysis, rejectedSuggestions: [suggestion("chat", reason)] }).rejected[0]!.reason, REJECTED_FALLBACK);
  }
});

test("no rejected suggestions and no conflicts give empty lists", () => {
  const view = viewOf(analyse("We need a menu page."));
  assert.deepEqual([view.rejected, view.conflicts], [[], []]);
});

test("rejected suggestions change no requirement, evidence or count", () => {
  const plain = analyse(DATES);
  const extra = analyse(DATES, [suggestion("chat"), suggestion("blog")]);
  assert.deepEqual(extra.requirements, plain.requirements);
  assert.deepEqual(extra.evidence, plain.evidence);
  assert.deepEqual(extra.completeness, plain.completeness);
  assert.deepEqual(viewOf(extra).cards, viewOf(plain).cards);
});

test("two conflicting dates show both quotations, original wording and the real explanation", () => {
  const [conflict, ...others] = viewOf(analyse(DATES)).conflicts;
  assert.equal(others.length, 0);
  assert.equal(conflict!.label, "Deadline");
  assert.equal(conflict!.complete, true);
  assert.deepEqual(conflict!.statements.map(s => s.quotes[0]!.text), ["by 15 January", "by 10 January"]);
  assert.deepEqual(conflict!.statements.map(s => s.quotes[0]!.context), ["Launch the website by 15 January.", "Actually, it must be live by 10 January."]);
  assert.deepEqual(conflict!.explanations, ["Possibly conflicting deadlines (or separate milestones): confirm which applies."]);
});

test("budget wording stays whole around Rs.", () => {
  const view = viewOf(analyse("Our budget is Rs. 50,000. The budget is Rs. 80,000."));
  assert.deepEqual(view.conflicts[0]!.statements.map(s => s.quotes[0]!.context), ["Our budget is Rs. 50,000.", "The budget is Rs. 80,000."]);
});

test("conflicting budgets and responsibilities, several in one decision", () => {
  assert.deepEqual(quoted(analyse("The budget is $500. The budget is $900.")), [["$500", "$900"]]);
  const view = viewOf(analyse("I will handle hosting. You will handle hosting. I will write the content. You will write the content."));
  assert.deepEqual(view.conflicts.map(c => c.label), ["Responsibilities", "Responsibilities"]);
  assert.deepEqual(view.conflicts[1]!.statements.map(s => s.quotes[0]!.text), ["I will write the content", "You will write the content"]);
});

test("each side of a conflict can be selected and highlights only its own words", () => {
  const view = viewOf(analyse(DATES));
  let selection = null;
  for (const statement of view.conflicts[0]!.statements) {
    const quote = statement.quotes[0]!;
    selection = toggleSelection(selection, { requirementId: statement.requirementId, quoteId: quote.id });
    const { item } = findSelected(view.cards, selection)!;
    const marked = buildSegments(view.request, rangesFor(view.request, item, selection!)).filter(s => s.highlighted);
    assert.deepEqual(marked.map(s => [s.text, s.start, s.active]), [[quote.text, quote.start, true]]);
  }
});

test("missing conflict evidence is reported as incomplete", () => {
  const analysis = analyse(DATES);
  const group = analysis.conflicts[0]!;
  for (const requirementIds of [[], [group.requirementIds[0]!], [group.requirementIds[0]!, "gone"]]) {
    assert.equal(viewOf({ ...analysis, conflicts: [{ ...group, requirementIds }] }).conflicts[0]!.complete, false);
  }
});

test("conflicts stay Unclear and neither side is chosen", () => {
  const analysis = analyse(DATES);
  const view = viewOf(analysis);
  const deadline = view.cards.find(c => c.id === "deadline")!;
  assert.equal(deadline.status, "unclear");
  assert.deepEqual(deadline.requirements.map(r => r.status), ["unclear", "unclear"]);
  assert.equal(view.conflicts[0]!.statements.length, 2);
  assert.equal(analysis.request, DATES);
});
