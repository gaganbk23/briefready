import { applyEdit } from "./answerOptions";
import type { ClientQuestion, DecisionId, FrozenQuestionList, QuestionDraft, QuestionEdit } from "../types/briefready";

export const emptyDraft = (requestRef: string): QuestionDraft => ({ requestRef, order: [], removed: [], added: [] });
export const sourceIdOf = (requestRef: string, generated: readonly ClientQuestion[]) =>
  JSON.stringify([requestRef, ...generated.map(q => [q.id, q.text])]);

/** A question written by the freelancer. It has no evidence and confirms nothing. */
export function customQuestion(item: QuestionDraft["added"][number], requestRef: string): ClientQuestion {
  const base: ClientQuestion = { id: item.id, number: 0, order: 0, decisionId: item.decisionId, covers: [item.decisionId], text: item.text,
    reason: "Added by us.", requirementIds: [], evidence: [], priority: 6, answerStatus: "open",
    answerMode: "text", answerOptions: [], allowOther: false, allowsMultipleSelection: false };
  return applyEdit(base, [{ questionId: item.id, requestRef, originalText: item.text, text: item.text, options: item.options, updatedAt: "" }], requestRef);
}

/** The editable list: generated plus added, minus removed, in the chosen order. `original` is the unedited question. */
export function buildDraft(generated: readonly ClientQuestion[], edits: readonly QuestionEdit[], draft: QuestionDraft | null | undefined, requestRef: string) {
  const d = draft?.requestRef === requestRef ? draft : emptyDraft(requestRef);
  const rank = (id: string) => { const i = d.order.indexOf(id); return i < 0 ? d.order.length : i; };
  return [...generated, ...d.added.map(a => customQuestion(a, requestRef))]
    .filter(q => !d.removed.includes(q.id))
    .sort((a, b) => rank(a.id) - rank(b.id))
    .map((q, i) => {
      const original = { ...q, number: i + 1, order: i };
      return { original, shown: applyEdit(original, edits, requestRef) };
    });
}

export function move(ids: readonly string[], id: string, step: -1 | 1): string[] {
  const next = [...ids], from = next.indexOf(id), to = from + step;
  if (from >= 0 && to >= 0 && to < next.length) [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") { Object.values(value).forEach(deepFreeze); Object.freeze(value); }
  return value;
}
/** A detached, read-only copy, also used for lists restored from storage. */
export const locked = <T,>(value: T): T => deepFreeze(structuredClone(value));

export function freezeQuestionList(questions: readonly ClientQuestion[], { requestRef = "", sourceId = "", version = 1, now = new Date().toISOString() } = {}): FrozenQuestionList {
  const unique = (values: readonly unknown[]) => new Set(values).size === values.length;
  if (!questions.length) throw new Error("Add at least one question before finalizing.");
  if (!unique(questions.map(q => q.id))) throw new Error("Two questions have the same ID.");
  if (!unique(questions.map(q => q.number))) throw new Error("Two questions have the same number.");
  for (const q of questions) {
    const options = q.answerOptions ?? [];
    if (!q.text.trim()) throw new Error("Every question needs wording.");
    if (!unique(options.map(o => o.optionLabel))) throw new Error("A question repeats an answer label.");
    if (options.some(o => !["A", "B", "C"].includes(o.optionLabel) || !o.optionValue.trim())) throw new Error("A question has an invalid answer choice.");
    if ((q.answerMode === "single" || q.answerMode === "choice_other") && !options.length) throw new Error("A choice question has no choices.");
  }
  const suffix = `${Date.parse(now).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return locked({ id: `SNAP-${suffix}`, listId: `LIST-${requestRef}-${version}`, version, createdAt: now, requestRef, sourceId,
    questions: questions.map((q, i) => ({ ...q, number: i + 1, order: i })) });
}

/**
 * Appends a snapshot. When one is already final and no new list was started, nothing changes,
 * so a later Copy action can call this safely every time.
 */
export function finalize(lists: readonly FrozenQuestionList[], drafting: boolean, questions: readonly ClientQuestion[], meta: { requestRef: string; sourceId: string; now?: string }) {
  if (lists.length && !drafting) return { frozenLists: lists, drafting: false };
  return { frozenLists: [...lists, freezeQuestionList(questions, { ...meta, version: lists.length + 1 })], drafting: false };
}
