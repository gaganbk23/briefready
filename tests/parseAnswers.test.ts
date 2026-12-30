import { test } from "node:test";
import assert from "node:assert/strict";
import { parseNumberedAnswers } from "../lib/parseAnswers";
import { saveReply } from "../lib/clientReply";
import { freezeQuestionList } from "../lib/questionSnapshot";
import { analyzeRequest } from "../lib/analyzeRequest";
import { generateProjectBrief } from "../lib/projectBrief";
import { initialState, load, save } from "../lib/storage";
import type { ClientQuestion, ClientReply, FrozenQuestionList, ParsedClientAnswer, ParsedReplyResult } from "../types/briefready";

const question = (n: number, choices: string[], extra: Partial<ClientQuestion> = {}): ClientQuestion => ({
  id: `Q-${n}`, number: n, order: n - 1, decisionId: "goal", covers: ["goal"], text: `Question number ${n}?`, reason: "test",
  requirementIds: [], evidence: [], priority: 1, answerStatus: "open",
  answerOptions: choices.map((optionValue, i) => ({ optionLabel: (["A", "B", "C"] as const)[i]!, optionValue })),
  answerMode: choices.length ? "choice_other" : "text", allowOther: choices.length > 0, allowsMultipleSelection: false, ...extra,
});
// 1–3 single choice with Other, 4 free text, 5 multiple choice, 6 strict single choice.
const list = freezeQuestionList([
  question(1, ["Yes", "No", "Not sure"]), question(2, ["Desktop — “only”", "Móvil 📱", "Both"]), question(3, ["x", "y", "z"]),
  question(4, []), question(5, ["One", "Two", "Three"], { allowsMultipleSelection: true }),
  question(6, ["Keep", "Drop"], { answerMode: "single", allowOther: false }),
]);
const reply = (text: string, snapshotId: string | null = list.id): ClientReply =>
  ({ id: "R1", text, snapshotId, createdAt: "t", updatedAt: "t", status: "ready" });

const all = (r: ParsedReplyResult) => [...r.validAnswers, ...r.invalidAnswers, ...r.ambiguousAnswers, ...r.duplicateAnswers, ...r.unrecognizedCodes]
  .sort((a, b) => a.start - b.start);
const parse = (text: string, l: FrozenQuestionList = list) => {
  const result = parseNumberedAnswers(reply(text, l.id), l);
  // Every parse: positions index the untouched reply, and no letter or digit goes missing.
  for (const a of all(result)) {
    assert.equal(text.slice(a.start, a.end), a.rawText);
    if (a.response) assert.equal(text.slice(a.response.start, a.response.end), a.response.text);
  }
  for (const f of result.freeText) assert.equal(text.slice(f.start, f.end), f.text);
  const covered = [...all(result), ...result.freeText];
  [...text].reduce((i, ch) => {
    if (/[\p{L}\p{N}]/u.test(ch) && !covered.some(c => i >= c.start && i < c.end)) assert.match(text.slice(Math.max(0, i - 4), i + 4), /and/i, `lost “${ch}” in ${text}`);
    return i + ch.length;
  }, 0);
  return result;
};
const codes = (items: readonly ParsedClientAnswer[]) => items.map(a => `${a.questionNumber}${a.optionLabel ?? a.kind}`);
const free = (r: ParsedReplyResult) => r.freeText.map(f => f.text);

test("1–4, 5: the supported formats all match the frozen questions", () => {
  for (const text of ["1B, 2A, 3C", "1B 2A 3C", "1) B, 2) A, 3) C", "1: B\n2: A\n3: C", "1:B\r\n2:A\r\n3:C", "1b,2a,3c.", "1 - B; 2 . A | 3=C",
    "Question 1 - Option B\nQuestion 2 - Option A\nQuestion 3 - Option C", "Q1. B, Q2. A, Q3. C", "  • 1B\n  • 2A\n  • 3C",
    "Hi there, 1B, 2A and 3C", "My answers: 1B 2A 3C", "Thanks! 1B. 2A. 3C.", "1 B 2 A 3 C", "1.B 2.A 3.C", "1B - 2A - 3C"]) {
    const r = parse(text);
    assert.deepEqual(codes(r.validAnswers), ["1B", "2A", "3C"], text);
    assert.deepEqual(r.validAnswers.map(a => [a.questionId, a.snapshotId, a.decisionId]), [1, 2, 3].map(n => [`Q-${n}`, list.id, "goal"]));
    assert.equal(r.status, "parsed", text);
  }
});
test("6: unknown question numbers are invalid", () => {
  const r = parse("12A, 0B");
  assert.deepEqual(r.invalidAnswers.map(a => [a.questionId, a.optionText]), [[null, null], [null, null]]);
  assert.match(r.invalidAnswers[0]!.problem!, /no question 12/);
});
test("7: unlisted letters are invalid and nothing is invented", () => {
  const r = parse("1D, 2X, 6C");
  assert.deepEqual([r.validAnswers.length, r.invalidAnswers.map(a => a.optionText)], [0, [null, null, null]]);
  assert.deepEqual(codes(parse("1A").validAnswers).concat(codes(parse("1C").validAnswers)), ["1A", "1C"]);
});
test("8, 22: missing, incomplete and unclear codes are reported, never accepted", () => {
  for (const text of ["1:", "2)", "Question 3 - ", "1 Other", "1 Other:", "1: B please", "Question 2: Option", "1: Option B because"]) {
    const r = parse(text);
    assert.deepEqual([r.validAnswers.length, r.unrecognizedCodes.length], [0, 1], text);
  }
  for (const text of ["B", "A, C", "1B?", "1AD", "1st", "１B", "1Bé"]) assert.equal(all(parse(text)).length, 0, text);
});
test("9: identical repeats count once", () => {
  const r = parse("3B, 3B");
  assert.deepEqual([codes(r.validAnswers), codes(r.duplicateAnswers)], [["3B"], ["3B"]]);
});
test("10: contradictions stay unresolved", () => {
  for (const text of ["2A, 2B", "2A, 2A, 2B", "2A\n2 Other: something else", "2AB", "2 A and C", "2A, 2D", "4: yes\n4: no"]) {
    const r = parse(text);
    assert.equal(r.validAnswers.length, 0, text);
    assert.ok(r.ambiguousAnswers.length >= 1, text);
  }
});
test("11: Other answers keep the client's words", () => {
  for (const [text, words] of [["1 Other: We need something different.", "We need something different."],
    ["2D - Please explain our special requirement.", "Please explain our special requirement."],
    ["1) Other - a “B” option, v2", "a “B” option, v2"], ["1: something of our own", "something of our own"]] as const) {
    const [a] = parse(text).validAnswers;
    assert.deepEqual([a!.kind, a!.response!.text, a!.optionLabel, a!.optionText], ["other", words, null, null], text);
  }
  assert.equal(parse("6 Other: no").invalidAnswers.length, 1);
  assert.equal(parse("6D - no").validAnswers.length, 0);
  assert.equal(parse("6: something else").invalidAnswers.length, 1);
  const r = parse("1 Other: blue, not red. 2A");
  assert.deepEqual([r.validAnswers[0]!.response!.text, codes(r.validAnswers)], ["blue, not red.", ["1other", "2A"]]);
});
test("12: free-text questions take words, not letters", () => {
  const r = parse("4: By 5 May, please");
  assert.deepEqual([r.validAnswers[0]!.kind, r.validAnswers[0]!.response!.text], ["written", "By 5 May, please"]);
  assert.equal(parse("4A").invalidAnswers.length, 1);
  assert.equal(parse("4 Other: x").invalidAnswers.length, 1);
});
test("13: multiple selections where the frozen question allows them", () => {
  for (const text of ["5A, 5C", "5AC", "5 A and C", "5A & C", "5: A, C", "5A+C"]) assert.deepEqual(codes(parse(text).validAnswers), ["5A", "5C"], text);
  assert.deepEqual(codes(parse("5A, 5A").duplicateAnswers), ["5A"]);
});
test("14: multiple selections elsewhere are ambiguous", () => {
  for (const text of ["1A, 1C", "1AC", "1A/C", "6A and B"]) assert.equal(parse(text).ambiguousAnswers.length, 2, text);
});
test("15: other writing is preserved with its position and not interpreted", () => {
  const text = "1B, 2A. Also, we now need online payments and a customer dashboard.";
  const r = parse(text);
  assert.deepEqual(codes(r.validAnswers), ["1B", "2A"]);
  assert.deepEqual(r.freeText, [{ start: 8, end: text.length, text: text.slice(8) }]);
  assert.deepEqual(free(parse("Hello!\n1B\nsee you soon 🎉")), ["Hello!", "see you soon 🎉"]);
  assert.deepEqual(free(parse("1B, a blog would help")), ["a blog would help"]);
});
test("16: numbers in ordinary sentences are not answers", () => {
  for (const text of ["We have 3 locations and 2 teams.", "Our budget is $2,500. Launch in 3 a.m. time.", "3D animations are needed.", "2 a day is fine",
    "We want version 2. A new logo too.", "Call at 5:30, or 4 p.m.", "3 - 4 weeks", "2.5 million visitors", "1. A blog is what we want", "Room 12B is ours",
    "> 1B\n> 2A", "Meet on the 1st."]) {
    const r = parse(text);
    assert.equal(r.validAnswers.filter(a => a.kind === "option").length, 0, text);
    if (!text.startsWith("1.")) assert.equal(all(r).length, 0, text);
  }
  assert.match(parse("I think 2A is good").warnings.join(), /not counted/);
  assert.match(parse("1B - actually no").warnings.join(), /follows/);
  assert.equal(all(parse("1. Question number 1?")).length, 0);
  assert.match(parse("1 Other: hi, 4: soon").warnings.join(), /another numbered answer/);
});
test("17: a missing or unlinked list is an error, not a guess", () => {
  for (const r of [parseNumberedAnswers(reply("1B"), undefined), parseNumberedAnswers(reply("1B", null), list), parseNumberedAnswers(reply("1B", "SNAP-gone"), list)]) {
    assert.deepEqual([r.status, all(r).length, free(r)], ["error", 0, ["1B"]]);
  }
});
test("18, 19: the reply's own snapshot decides the meaning, not a newer list", () => {
  const newer = freezeQuestionList([question(1, ["Completely different", "Other words"])], { version: 2 });
  assert.equal(parse("1B").validAnswers[0]!.optionText, "No");
  assert.equal(parse("1B", newer).validAnswers[0]!.optionText, "Other words");
  assert.equal(parseNumberedAnswers(reply("1B"), newer).status, "error");
});
test("19, 21: exact Unicode option text and positions", () => {
  assert.equal(parse("2A").validAnswers[0]!.optionText, "Desktop — “only”");
  const r = parse("🎉 Héllo — ₹5,000.\n2B\n4: Café déjà vu ☕");
  assert.equal(r.validAnswers[0]!.optionText, "Móvil 📱");
  assert.equal(r.validAnswers[1]!.response!.text, "Café déjà vu ☕");
});
test("20: reply and snapshot are not changed, and parsing is repeatable", () => {
  const input = Object.freeze(reply("  1B \n\n extra  ")), before = JSON.stringify([input, list]);
  assert.deepEqual(parseNumberedAnswers(input, list), parseNumberedAnswers(input, list));
  assert.equal(JSON.stringify([input, list]), before);
});
test("invalid answers never modify the Project Brief; the result survives refresh", () => {
  const request = "We need a new website with a menu page. Make it modern.";
  const analysis = analyzeRequest(request), projectBrief = generateProjectBrief(analysis);
  const clientReplies = saveReply([], "12A, 1D, 1B, 1C and add payments", list.id).replies;
  const state = { ...initialState, request, analysis, projectBrief, step: 4, reached: 4, frozenLists: [list], clientReplies };
  const before = JSON.stringify(state);
  const parsedReplies = [parseNumberedAnswers(clientReplies[0]!, list)];
  assert.equal(JSON.stringify(state), before);
  const store = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
  save({ ...state, parsedReplies });
  const restored = load();
  assert.deepEqual(restored.parsedReplies, parsedReplies);
  assert.deepEqual(restored.projectBrief, projectBrief);
});
