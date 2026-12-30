// Static source and colour checks. They do not replace browser or screen reader testing.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const part = (name: string) => read(`components/${name}.tsx`);
const css = read("app/globals.css");
const has = (name: string, ...bits: string[]) => bits.forEach(b => assert.ok(part(name).includes(b), `${name}: ${b}`));
const lum = (token: string) => {
  const hex = css.match(new RegExp(`--color-${token}: #([0-9a-f]{3,6})`))![1]!;
  const full = hex.length === 3 ? [...hex].map(c => c + c).join("") : hex;
  const [r, g, b] = [0, 2, 4].map(i => { const v = parseInt(full.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); };

test("page headings", () => { has("EvidenceReviewStep", "<h1", '<h2 id="decisions"'); has("ReviewChangesStep", "<h1", "Proposed changes</h2>"); });
test("form labels", () => { has("RequestStep", 'htmlFor="req"'); has("ClientReplyStep", 'htmlFor="reply"', "reply-error"); });
test("keyboard navigation", () => { has("WizardLayout", "skip-link", "heading.focus()"); has("StepProgress", '"Escape"'); });
test("visible focus", () => assert.match(css, /:focus-visible \{ outline: 2px solid/));
test("button names", () => has("ReviewChangesStep", "aria-describedby={`title-"));
test("expandable sections", () => { has("StepProgress", "aria-expanded={open}"); has("ReviewSection", "<summary"); });
test("dialog", () => has("WizardLayout", "showModal()", 'method="dialog"', "autoFocus", "aria-labelledby"));
test("notifications", () => { has("CopyQuestions", 'role="status"'); assert.ok(!part("RequestStep").includes("aria-busy")); });
test("status has text and icon", () => has("StatusBadge", '"Confirmed"', '"Unclear"', '"Missing"', "<Icon"));
test("reduced motion", () => assert.match(css, /prefers-reduced-motion: reduce/));
test("contrast", () => {
  for (const [f, b] of [["ink", "canvas"], ["ink-2", "surface-2"], ["ok", "ok-bg"], ["warn", "warn-bg"], ["miss", "miss-bg"], ["teal", "canvas"], ["royal", "surface"]])
    assert.ok(ratio(f!, b!) >= 4.5, `${f} on ${b}: ${ratio(f!, b!).toFixed(2)}`);
  assert.ok(ratio("field-line", "surface") >= 3);
});
