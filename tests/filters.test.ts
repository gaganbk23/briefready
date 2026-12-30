import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRequest } from "../lib/analyzeRequest";
import { EXAMPLE } from "../lib/constants";
import { buildEvidenceView, type EvidenceView } from "../lib/evidenceView";
import { FILTERS, filterCards } from "../lib/filters";
import { initialState } from "../lib/storage";

const view = buildEvidenceView({ ...initialState, request: EXAMPLE, analysis: analyzeRequest(EXAMPLE) }) as Extract<EvidenceView, { kind: "ready" }>;

test("All shows the 12 decisions; each status filter matches its summary count, in order", () => {
  assert.equal(filterCards(view.cards, "all").length, 12);
  for (const status of ["confirmed", "unclear", "missing"] as const) {
    const shown = filterCards(view.cards, status);
    assert.equal(shown.length, view.summary[status]);
    assert.ok(shown.every(card => card.status === status));
    assert.deepEqual(shown.map(c => c.number), shown.map(c => c.number).sort((a, b) => a - b));
  }
  assert.deepEqual(FILTERS.map(f => f.label), ["All", "Confirmed", "Unclear", "Missing"]);
});

test("filtering changes no decision", () => {
  const before = JSON.stringify(view.cards);
  FILTERS.forEach(f => filterCards(view.cards, f.id));
  assert.equal(JSON.stringify(view.cards), before);
});
