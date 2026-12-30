import { test } from "node:test";
import assert from "node:assert/strict";
import { COPY_SUCCESS, copyQuestions, exportQuestionsAsText as text, markCopied } from "../lib/copyQuestions";
import { locked, sourceIdOf } from "../lib/questionSnapshot";
import { initialState, load, save } from "../lib/storage";
import type { ClientQuestion } from "../types/briefready";

const base = { decisionId: "content", covers: ["content"], reason: "r", requirementIds: [], evidence: [], priority: 3, answerStatus: "open", allowsMultipleSelection: false } as const;
const choice: ClientQuestion = { ...base, id: "a", number: 1, order: 0, text: "Who writes the “text” — ₹?", answerMode: "choice_other", allowOther: true,
  answerOptions: [{ optionLabel: "A", optionValue: "I will." }, { optionLabel: "B", optionValue: "You will." }] };
const free: ClientQuestion = { ...base, id: "b", number: 2, order: 1, text: "What date?", answerMode: "text", allowOther: false, answerOptions: [] };
const meta = { requestRef: "REQ-1", sourceId: sourceIdOf("REQ-1", [choice, free]) };
const ok = async () => true, denied = async () => false;

test("export has the exact numbering, wording, choices, Other, free text and reply help", () => {
  const out = text({ questions: [choice, free] });
  assert.ok(out.startsWith("BRIEFREADY — QUESTIONS FOR YOUR PROJECT\n\nPlease answer"));
  assert.ok(out.includes("1. Who writes the “text” — ₹?\n\n   A) I will.\n   B) You will.\n   Other: Please explain.\n\n2. What date?\n\nHOW TO REPLY"));
  assert.doesNotMatch(out, /C\) /);
  assert.ok(out.includes("Example: 1B, 2A, 3C."));
  assert.match(COPY_SUCCESS, /now locked/);
});
test("first copy freezes; later copies ignore draft edits and add no snapshot", async () => {
  const first = await copyQuestions([], true, [choice, free], meta, ok);
  assert.equal(first.copied, true);
  assert.equal(first.frozenLists.length, 1);
  const again = await copyQuestions(first.frozenLists, false, [{ ...free, text: "edited" }], meta, ok);
  assert.equal(again.frozenLists, first.frozenLists);
  assert.equal(again.text, first.text);
  assert.equal(again.list.id, first.list.id);
});
test("a failed copy reports it, provides the text and leaves the draft alone", async () => {
  const draft = [choice, free], before = JSON.stringify(draft);
  const result = await copyQuestions([], true, draft, meta, denied);
  assert.equal(result.copied, false);
  assert.equal(result.text, text({ questions: draft }));
  assert.equal(JSON.stringify(draft), before);
});
test("snapshot and copy state survive refresh; a changed analysis is detectable", async () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
  const { frozenLists, list, text: sent } = await copyQuestions([], true, [choice, free], meta, ok);
  const copiedAt = markCopied({}, list.id, "2026-12-30T00:00:00Z");
  assert.equal(markCopied(copiedAt, list.id), copiedAt);
  save({ ...initialState, frozenLists, copiedAt });
  const restored = locked(load().frozenLists!);
  assert.equal(text(restored[0]!), sent);
  assert.deepEqual(load().copiedAt, copiedAt);
  assert.notEqual(restored[0]!.sourceId, sourceIdOf("REQ-2", [choice]));
});
