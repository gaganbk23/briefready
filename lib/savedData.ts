import { DECISION_IDS } from "./constants";
import type { AppState } from "../types/briefready";

/*
 * Checks saved data only as far as needed to use it safely. A missing optional field is fine;
 * a value of the wrong shape is dropped on its own, so the rest of the project survives.
 */

type Check = (value: unknown) => boolean;
const object: (v: unknown) => v is Record<string, unknown> = (v): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const string: Check = v => typeof v === "string";
const number: Check = v => typeof v === "number" && Number.isFinite(v);
const list = (item: Check = object): Check => v => Array.isArray(v) && v.every(item);
const shape = (fields: Record<string, Check>): Check => v => object(v) && Object.entries(fields).every(([k, ok]) => ok(v[k]));
const strings = (...keys: string[]): Record<string, Check> => Object.fromEntries(keys.map(k => [k, string]));
const lists = (...keys: string[]): Record<string, Check> => Object.fromEntries(keys.map(k => [k, list()]));
const optional = (ok: Check): Check => v => v === undefined || v === null || ok(v);

const oneOf = (...values: string[]): Check => v => typeof v === "string" && values.includes(v);
const DECIDED = ["accepted", "rejected", "needs_clarification"];
const STATUS = oneOf("pending", ...DECIDED);
/* Screens look labels up by these, so an unknown value is damage, not just an odd string. */
const DECISION = oneOf(...DECISION_IDS);
const STATE = oneOf("confirmed", "unclear", "missing");
const some = (item: Check): Check => v => list(item)(v) && (v as unknown[]).length > 0;

/* Everything a screen reads from a nested item. Text must be text: an object in its place cannot be drawn. */
const span = { text: string, start: number, end: number };
const quote = shape({ ...span, ...strings("id", "source") });
const answer = shape({ ...strings("snapshotId", "questionId", "questionText"), questionNumber: number,
  optionLabel: optional(string), optionText: optional(string), response: optional(string) });
const change = shape({ ...strings("id", "replyId", "decisionId", "changeType", "previousValue", "proposedValue"),
  originalEvidence: list(quote), replyEvidence: list(quote), answers: list(answer), requirementIds: list(string),
  conflict: optional(string), explanation: optional(string), previousStatus: STATE, proposedStatus: STATE });
const fingerprint: Check = v => { try { return Array.isArray(JSON.parse(v as string)); } catch { return false; } };
const option = shape(strings("optionLabel", "optionValue"));
const question = shape({ ...strings("id", "text"), decisionId: DECISION, number, covers: list(DECISION), evidence: list(quote),
  answerOptions: optional(list(option)), reason: optional(string) });
const parsedAnswer = shape({ ...strings("id", "answerCode", "rawText"), questionNumber: number, start: number, end: number,
  status: oneOf("valid", "invalid", "ambiguous", "duplicate", "unrecognized"),
  optionText: optional(string), problem: optional(string), response: optional(shape(span)) });
const replyItem = shape({ ...strings("id", "replyId", "type", "note"), decisionId: DECISION, evidence: some(quote), relatedRequirementIds: list(string) });
const replyConflict = shape({ ...strings("id", "explanation"), decisionId: DECISION, originalEvidence: list(quote), replyRequirements: list(replyItem) });

/** Arrays whose damaged items can be dropped one at a time. */
const ITEMS: Partial<Record<keyof AppState, Check>> = {
  addedByUs: shape(strings("id", "kind", "text", "createdAt", "updatedAt", "requestRef")),
  checklist: shape(strings("requirementId", "decisionId", "quotation", "completedAt")),
  questionEdits: shape({ ...strings("questionId", "requestRef", "originalText", "text"), options: list(string) }),
  frozenLists: shape({ ...strings("id", "createdAt", "requestRef"), version: number,
    questions: some(question) }),
  clientReplies: shape(strings("id", "text", "createdAt", "updatedAt")),
  parsedReplies: shape({ ...strings("replyId", "replyUpdatedAt"), warnings: list(string), freeText: list(shape(span)),
    validAnswers: list(parsedAnswer), invalidAnswers: list(parsedAnswer), ambiguousAnswers: list(parsedAnswer),
    duplicateAnswers: list(parsedAnswer), unrecognizedCodes: list(parsedAnswer) }),
  replyAnalyses: shape({ ...strings("replyId", "replyUpdatedAt"), warnings: list(string),
    newRequirements: list(replyItem), changes: list(replyItem), reaffirmed: list(replyItem), newExclusions: list(replyItem),
    uncertain: list(replyItem), conflicts: list(replyConflict), unclassified: list(shape({ ...span, reason: string })) }),
  proposalSets: shape({ ...strings("replyId", "replyUpdatedAt", "requestRef"),
    proposals: list(v => change(v) && shape({ reviewStatus: STATUS })(v)), warnings: list(shape(strings("id", "reason", "text"))) }),
  reviews: shape({ status: oneOf(...DECIDED), reviewedAt: string, note: optional(string), fingerprint, change }),
  history: shape({ ...strings("id", "proposalId", "proposalKey", "at", "decisionId", "changeType", "previousValue", "proposedValue"),
    action: oneOf(...DECIDED, "changed", "outdated", "applied"), newStatus: STATUS, previousStatus: STATUS,
    note: optional(string), conflict: optional(string),
    originalEvidence: list(quote), replyEvidence: list(quote), questions: list(answer), limitations: list(string) }),
  applications: shape({ ...strings("id", "requestRef", "appliedAt"), change }),
};

const requirement = shape({ ...strings("id", "type"), decisionId: DECISION, status: STATE, evidence: list(quote), explanation: optional(string) });
const decision = shape({ status: STATE, explanation: optional(string), requirements: list(requirement), evidence: list(quote) });

/** Values that are replaced as a whole. */
const VALUES: Partial<Record<keyof AppState, Check>> = {
  request: string, reply: string, step: number, reached: number,
  analysis: optional(shape({ request: string, requirements: list(requirement),
    decisions: v => object(v) && Object.values(v).every(decision),
    conflicts: list(shape({ requirementIds: list(string), evidence: list(quote) })) })),
  questionDraft: optional(shape({ requestRef: string, order: list(string), removed: list(string),
    added: list(shape({ ...strings("id", "text", "decisionId"), options: list(string) })) })),
  copiedAt: v => object(v) && Object.values(v).every(string),
  replySnapshotId: optional(string),
  lastApply: optional(shape({ count: number, skipped: list(string), checklist: optional(shape({ failures: list(string) })) })),
};

export function repairState(saved: unknown, fallback: AppState): { state: AppState; damaged: boolean } {
  if (!object(saved)) return { state: fallback, damaged: true };
  const state: Record<string, unknown> = { ...fallback, ...saved };
  let damaged = false;
  for (const [key, ok] of Object.entries(VALUES)) {
    if (key in saved && !ok(saved[key])) { state[key] = fallback[key as keyof AppState]; damaged = true; }
  }
  for (const [key, ok] of Object.entries(ITEMS)) {
    const value = saved[key];
    if (value === undefined) continue;
    const kept = Array.isArray(value) ? value.filter(ok) : [];
    if (!Array.isArray(value) || kept.length !== value.length) damaged = true;
    state[key] = kept;
  }
  return { state: state as unknown as AppState, damaged };
}
