import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRequest } from "../lib/analyzeRequest";
import { buildEvidenceView, type EvidenceView, type RequirementView } from "../lib/evidenceView";
import { buildSegments, findSelected, isVerifiedQuote, rangesFor, toggleSelection, toneOf, type HighlightRange, type Selection } from "../lib/highlight";
import { initialState } from "../lib/storage";

const at = () => new Date("2026-12-30T00:00:00.000Z");
const cardsFor = (request: string) => {
  const view = buildEvidenceView({ ...initialState, request, analysis: analyzeRequest(request, { now: at }) });
  assert.equal(view.kind, "ready");
  return (view as Extract<EvidenceView, { kind: "ready" }>).cards;
};
const MIXED = "Our goal is to increase online sales.\nWe need a menu page, a contact form and maybe a blog later.\nWe do not need online payments.\nThe deadline is 15 March 2027. The deadline is 20 April 2027.";
const items = (request: string) => cardsFor(request).flatMap(c => c.requirements);

const quote = (request: string, text: string, from = 0, id = text) => {
  const start = request.indexOf(text, from);
  return { id, text, start, end: start + text.length };
};
const item = (quotes: RequirementView["quotes"]): RequirementView =>
  ({ id: "r", kind: "requirement", status: "confirmed", quotes, conflicts: [], details: [] });
const render = (request: string, ranges: readonly HighlightRange[]) => {
  const segments = buildSegments(request, ranges);
  assert.equal(segments.map(s => s.text).join(""), request, "no missing or duplicated text");
  segments.forEach((s, i) => assert.equal(s.start, i === 0 ? 0 : segments[i - 1]!.end));
  return segments;
};
const marked = (request: string, ranges: readonly HighlightRange[]) =>
  render(request, ranges).filter(s => s.highlighted).map(s => s.text);

for (const tone of ["confirmed", "unclear", "exclusion"] as const) {
  test(`selecting a ${tone} requirement highlights exactly its quotations`, () => {
    const chosen = items(MIXED).find(r => toneOf(r) === tone)!;
    assert.ok(chosen);
    const ranges = rangesFor(MIXED, chosen, { requirementId: chosen.id });
    assert.deepEqual(marked(MIXED, ranges), chosen.quotes.map(q => q.text));
    assert.ok(ranges.every(r => r.active));
  });
}

test("switching requirements leaves no old highlight; choosing again or clearing removes it", () => {
  const cards = cardsFor(MIXED);
  const [a, b] = cards.flatMap(c => c.requirements);
  let selection: Selection | null = toggleSelection(null, { requirementId: a!.id });
  selection = toggleSelection(selection, { requirementId: b!.id });
  const found = findSelected(cards, selection)!;
  assert.equal(found.item.id, b!.id);
  assert.deepEqual(marked(MIXED, rangesFor(MIXED, found.item, selection!)), b!.quotes.map(q => q.text));
  assert.equal(toggleSelection(selection, { requirementId: b!.id }), null);
  assert.equal(findSelected(cards, null), null);
  assert.equal(findSelected(cards, { requirementId: "gone" }), null);
  assert.deepEqual(marked(MIXED, []), []);
});

test("all quotations of a requirement are highlighted; a chosen one alone is active", () => {
  const request = "Add a gallery. Later, add the gallery again.";
  const r = item([quote(request, "gallery", 0, "q1"), quote(request, "gallery", 14, "q2")]);
  assert.deepEqual(marked(request, rangesFor(request, r, { requirementId: "r" })), ["gallery", "gallery"]);
  const one = render(request, rangesFor(request, r, { requirementId: "r", quoteId: "q2" })).filter(s => s.highlighted);
  assert.deepEqual(one.map(s => s.active), [false, true]);
  assert.equal(one[1]!.start, request.lastIndexOf("gallery"));
});

test("a repeated phrase is highlighted only at its stored position", () => {
  const request = "menu page, menu page, menu page";
  const second = quote(request, "menu page", 1);
  const segments = render(request, rangesFor(request, item([second]), { requirementId: "r" }));
  assert.deepEqual(segments.filter(s => s.highlighted).map(s => [s.start, s.end]), [[11, 20]]);
});

test("overlapping, nested and identical ranges become flat segments", () => {
  const request = "abcdefghij";
  const ranges = [{ start: 1, end: 6, active: false }, { start: 4, end: 9, active: true }, { start: 2, end: 3, active: false }, { start: 1, end: 6, active: false }];
  const segments = render(request, ranges).filter(s => s.highlighted);
  assert.deepEqual(segments.map(s => s.text), ["b", "c", "d", "ef", "ghi"]);
  assert.deepEqual(segments.map(s => s.active), [false, false, false, true, true]);
  assert.deepEqual(render(request, [...ranges].reverse()), render(request, ranges));
});

test("adjacent ranges stay separate", () => {
  assert.deepEqual(marked("abcdef", [{ start: 0, end: 3, active: true }, { start: 3, end: 6, active: true }]), ["abc", "def"]);
});

test("quotations across line breaks keep the original characters", () => {
  const request = "We need:\r\n  - a Menu,\n  - a form!  ";
  const q = quote(request, "a Menu,\n  - a form!");
  assert.ok(isVerifiedQuote(request, q));
  assert.deepEqual(marked(request, rangesFor(request, item([q]), { requirementId: "r" })), [q.text]);
});

test("Unicode and emoji use JavaScript string positions", () => {
  const request = "नमस्ते 👋 we need a café page ☕🎉 soon";
  const q = quote(request, "café page ☕🎉");
  assert.deepEqual(marked(request, rangesFor(request, item([q]), { requirementId: "r" })), ["café page ☕🎉"]);
  const emoji = request.indexOf("👋");
  assert.equal(isVerifiedQuote(request, { text: request.slice(emoji + 1, emoji + 4), start: emoji + 1, end: emoji + 4 }), false, "half an emoji");
});

test("invalid positions and wrong text are never highlighted and never throw", () => {
  const request = "We need a menu page.";
  const good = quote(request, "menu");
  const bad = [
    { ...good, start: -1 }, { ...good, end: 999 }, { ...good, start: 14, end: 10 }, { ...good, start: 10.5 },
    { ...good, start: NaN }, { ...good, start: undefined }, { ...good, end: undefined }, { ...good, text: undefined },
    { ...good, text: "Menu" }, { ...good, text: "menu " }, { ...good, start: good.start + 1 }, { ...good, text: "", end: good.start },
  ] as unknown as RequirementView["quotes"];
  for (const q of bad) assert.equal(isVerifiedQuote(request, q), false, JSON.stringify(q));
  assert.deepEqual(marked(request, rangesFor(request, item(bad), { requirementId: "r" })), []);
  assert.deepEqual(marked(request, rangesFor(request, item([...bad, good]), { requirementId: "r" })), ["menu"]);
});

test("every range from real analysis matches the request, which stays unchanged", () => {
  const request = `${MIXED}\nBudget is Rs. 50,000 🎉 and it must work on mobile.`;
  const before = request.slice();
  for (const r of items(request)) {
    const ranges = rangesFor(request, r, { requirementId: r.id });
    assert.equal(ranges.length, r.quotes.length);
    ranges.forEach((range, i) => assert.equal(request.slice(range.start, range.end), r.quotes[i]!.text));
    render(request, ranges);
  }
  assert.equal(request, before);
});

test("an empty request renders nothing", () => {
  assert.deepEqual(buildSegments("", []), []);
});
