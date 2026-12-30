import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRequest as analyze } from "../lib/analyzeRequest";
import { generateClientQuestions as generate } from "../lib/clientQuestions";
import { DECISION_IDS } from "../lib/constants";
import type { AnalysisResult, DecisionId } from "../types/briefready";

const ask = (request: string) => generate(analyze(request));
const of = (request: string, id: DecisionId) => ask(request).filter(q => q.covers.includes(id));
const BARE = "Hello there, how are you doing today?";

test("missing decisions are all asked, with scope combined", () => {
  const questions = ask(BARE);
  assert.deepEqual(new Set(questions.flatMap(q => q.covers)), new Set(DECISION_IDS));
  assert.equal(questions.length, 11);
  for (const id of ["content", "budget", "audience", "definition_of_done", "maintenance"] as const) assert.equal(of(BARE, id).length, 1, id);
  assert.match(of(BARE, "content")[0]!.text, /you, us, or both/);
});
test("priority order, sequential numbers, no repeats, deterministic", () => {
  const questions = ask(BARE);
  assert.deepEqual(questions.map(q => q.priority), [...questions.map(q => q.priority)].sort());
  assert.deepEqual(questions.map(q => q.number), questions.map((_, i) => i + 1));
  assert.equal(new Set(questions.map(q => q.text)).size, questions.length);
  assert.deepEqual(questions, ask(BARE));
});
test("confirmed decisions are not asked", () => {
  assert.equal(of("Our goal is to increase online sales. Our budget is Rs. 50,000.", "budget").length, 0);
});
test("vague design and timing get specific questions with evidence", () => {
  const request = "Make the website modern. We need it quickly.";
  assert.equal(of(request, "design")[0]!.text, "Which two websites represent the visual style you want?");
  assert.equal(of(request, "deadline")[0]!.text, "What exact date must the website be launched?");
  for (const q of ask(request).flatMap(q => q.evidence)) assert.equal(request.slice(q.start, q.end), q.text);
});
test("conflicting dates give one question that keeps both quotations", () => {
  const [question, ...rest] = of("The website must launch by 5 March 2027. It must be live by 20 April 2027.", "deadline");
  assert.equal(rest.length, 0);
  assert.equal(question!.text, "Your request mentions two different launch dates. Which date should we follow?");
  assert.deepEqual(question!.evidence.map(q => q.text), ["by 5 March 2027", "by 20 April 2027"]);
  assert.equal(question!.requirementIds.length, 2);
});
test("wording both wanted and ruled out is asked as a conflict", () => {
  const [question] = of("We need online payments. We do not need online payments.", "pages_features");
  assert.match(question!.text, /Which should we follow/);
  assert.equal(question!.evidence.length, 2);
});
test("rejected suggestions never create or change questions", () => {
  const analysis = analyze(BARE);
  const rejected = [{ id: "r1", decisionId: "design" as const, suggestion: "Dark mode" }];
  assert.deepEqual(generate({ ...analysis, rejectedSuggestions: rejected }), generate(analysis));
});
test("no unresolved decisions gives no questions", () => {
  const request = "abcdefghijklmnopqrstuvwxyz";
  const requirements = DECISION_IDS.map((decisionId, i) => ({ id: `r${i}`, decisionId, type: "requirement", status: "confirmed",
    evidence: [{ id: `q${i}`, requirementId: `r${i}`, source: "request", text: request[i]!, start: i, end: i + 1 }] }));
  assert.deepEqual(generate({ ...analyze(request + " words"), request, requirements, conflicts: [] } as unknown as AnalysisResult), []);
});
