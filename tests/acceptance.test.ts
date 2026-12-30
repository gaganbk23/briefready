import { test } from "node:test";
import assert from "node:assert/strict";
import { detectDefinitionOfDone as done, detectMaintenance as care, detectRequirements } from "../lib/detection";
import { createAnalysisResult, isExactQuote } from "../lib/analysisResult";

/** C = confirmed, U = unclear, X = exclusion. */
function check(detector: typeof done, request: string, expected: string) {
  const items = detector(request);
  for (const q of items.flatMap(i => i.evidence)) {
    assert.equal(request.slice(q.start, q.end), q.text);
    assert.ok(isExactQuote(q, request));
  }
  assert.equal(items.map(i => (i.status === "confirmed" ? "C" : "U") + (i.type === "exclusion" ? "X" : "")).join(" "), expected, request);
}

test("definition of done", () => ([
  ["The website must work correctly on mobile and desktop.", "C"],
  ["The website must be tested before delivery.", "C"],
  ["Make sure the contact form works and sends an email.", "C"],
  ["Customers must be able to complete checkout.", "C"],
  ["I will approve the project after checking all features.", "C"],
  ["The site should have no broken links.", "C"],
  ["All agreed pages must be completed.", "C"],
  ["Fix all bugs before delivery.", "C"],
  ["Make sure everything is perfect.", "U"],
  ["It should work properly.", "U"],
  ["I want a high-quality website.", "U"],
  ["Build a modern website.", ""],
  ["We need a website with a contact form.", ""],
  ["We do not need final approval.", "CX"],
  ["The website is accepted after all tests pass. Approval only happens after a manual review.", "U U"],
  ["The site must be tested. The site must be tested.", "C"],
  ["", ""],
] as const).forEach(([r, e]) => check(done, r, e)));

test("maintenance", () => ([
  ["I need three months of free maintenance.", "C"],
  ["We need monthly maintenance.", "C"],
  ["We need weekly backups.", "C"],
  ["The developer must fix bugs for 30 days after delivery.", "C"],
  ["You should provide ongoing technical support.", "C"],
  ["The website should receive regular security updates.", "C"],
  ["Include hosting maintenance.", "C"],
  ["You must handle domain renewal every year.", "C"],
  ["We will manage updates after launch.", "CX"],
  ["Hosting maintenance is handled by our internal team.", "CX"],
  ["We do not require ongoing maintenance.", "CX"],
  ["Maintenance is not included in the project.", "CX"],
  ["Maybe we will need monthly updates later.", "U"],
  ["Provide support whenever needed.", "U"],
  ["Build a website with secure login.", ""],
  ["Fix all bugs before delivery.", ""],
  ["The site must support mobile phones.", ""],
  ["Three months of maintenance are included. Later, maintenance is not required.", "U UX"],
  ["", ""],
] as const).forEach(([r, e]) => check(care, r, e)));

test("multiple items, duration, special characters and integration", () => {
  const request = "  “Café” site — 🚀\n- We need weekly backups.\n- Fix bugs for 30 days after launch.\n- The checkout must work.";
  check(care, request, "C C");
  check(done, request, "C");
  assert.deepEqual(care(request).map(i => i.details?.duration ?? i.details?.frequency), ["weekly", "30 days"]);
  check(care, "We need weekly backups. We need weekly backups.", "C");
  const all = detectRequirements(request);
  assert.equal(new Set(all.map(i => i.id)).size, all.length);
  assert.doesNotThrow(() => createAnalysisResult({ request, requirements: all, createdAt: "2026-12-30T00:00:00.000Z" }));
});
