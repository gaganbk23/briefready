import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRequest } from "../lib/analyzeRequest";
import { generateClientQuestions } from "../lib/clientQuestions";
import { isOutdated, replySnapshot, saveReply } from "../lib/clientReply";
import { freezeQuestionList, locked, sourceIdOf } from "../lib/questionSnapshot";
import { generateProjectBrief } from "../lib/projectBrief";
import { initialState, load, save } from "../lib/storage";
import { openStep } from "../lib/workflow";

const REQUEST = "Hello there, how are you doing today?";
const analysis = analyzeRequest(REQUEST), brief = generateProjectBrief(analysis);
const questions = generateClientQuestions(analysis);
const meta = { requestRef: brief.requestRef, sourceId: sourceIdOf(brief.requestRef, questions) };
const v1 = freezeQuestionList(questions, meta), v2 = freezeQuestionList(questions, { ...meta, version: 2 });
const RAW = "  1B,  2a \n\nAlso — ₹5,000 is teh budget.  \n";

test("the reply is kept exactly and linked to its list", () => {
  const { replies } = saveReply([], RAW, v1.id);
  assert.deepEqual([replies[0]!.text, replies[0]!.snapshotId, replies[0]!.status], [RAW, v1.id, "ready"]);
});
test("empty and whitespace-only replies are refused", () => {
  for (const text of ["", " \n\t "]) assert.ok(saveReply([], text, v1.id).error);
});
test("saving again updates one reply; another list gets its own", () => {
  const first = saveReply([], "1A", v1.id, "2026-12-01T00:00:00Z").replies;
  const next = saveReply(first, "1B", v1.id, "2026-12-02T00:00:00Z").replies;
  assert.deepEqual([next.length, next[0]!.id, next[0]!.createdAt, next[0]!.updatedAt], [1, first[0]!.id, first[0]!.createdAt, "2026-12-02T00:00:00Z"]);
  assert.equal(saveReply(next, "2C", v2.id).replies.length, 2);
});
test("the copied list is preferred, and no list is invented", () => {
  assert.equal(replySnapshot([v1, v2], { [v1.id]: "x" }), v1);
  assert.equal(replySnapshot([v1, v2], { [v1.id]: "x" }, v2.id), v2);
  assert.equal(replySnapshot([], {}), undefined);
});
test("outdated lists are detected", () => {
  assert.equal(isOutdated(v1, analysis), false);
  assert.equal(isOutdated(v1, analyzeRequest("We need a logo designed for our shop.")), true);
});
test("reply survives refresh without touching questions or brief; step 6 opens", () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
  const clientReplies = saveReply([], RAW, v1.id).replies;
  const state = { ...initialState, request: REQUEST, analysis, projectBrief: brief, step: 4, reached: 5, reply: RAW, frozenLists: [v1], clientReplies };
  save(state);
  const restored = load();
  assert.equal(restored.reply, RAW);
  assert.deepEqual(restored.clientReplies, clientReplies);
  assert.deepEqual(locked(restored.frozenLists), [v1]);
  assert.deepEqual(restored.projectBrief, brief);
  assert.equal(openStep(restored, 5).step, 5);
});
