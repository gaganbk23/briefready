import { keyOf, reopenProposal, reviewEntries, reviewProposal } from "./review";
import type { AppState, ChangeHistoryEntry, HistoryAction, ProposalReview, ProposedChange, ReviewStatus } from "../types/briefready";

/* Append-only: every function returns the old events unchanged, followed by any new one. */

export const historyOf = (state: AppState): readonly ChangeHistoryEntry[] =>
  Array.isArray(state.history) ? state.history.filter(e => e?.id && e.proposalKey) : [];

interface Event { action: HistoryAction; previousStatus: ReviewStatus; newStatus: ReviewStatus; at: string; note: string | null; requestRef: string; eventRef?: string }

export function recordChangeHistory(history: readonly ChangeHistoryEntry[], p: ProposedChange, event: Event): readonly ChangeHistoryEntry[] {
  if (event.eventRef && history.some(e => e.eventRef === event.eventRef)) return history;
  const limitations = [
    ...(p.originalEvidence.length ? [] : ["No quotation from the original request is linked to this suggestion."]),
    ...(p.replyEvidence.length ? [] : ["No quotation from the client’s reply was saved."]),
  ];
  return [...history, {
    ...event, id: `H${history.length + 1}-${Date.parse(event.at)}`, proposalId: p.id, proposalKey: keyOf(p),
    decisionId: p.decisionId, changeType: p.changeType, previousValue: p.previousValue, proposedValue: p.proposedValue,
    conflict: p.conflict, originalEvidence: p.originalEvidence.map(q => ({ ...q })), replyEvidence: p.replyEvidence.map(q => ({ ...q })),
    questions: p.answers.map(a => ({ ...a })), limitations,
  }];
}

const refOf = (review: ProposalReview): string => JSON.parse(review.fingerprint)[0];

/** Accept, reject or mark for clarification, with its history event, as one state change. */
export function applyReview(state: AppState, key: string, status: Exclude<ReviewStatus, "pending">, note = "", now: () => Date = () => new Date()) {
  const result = reviewProposal(state, key, status, note, now);
  if ("error" in result) return result;
  const review = result.reviews[result.reviews.length - 1]!;
  return { reviews: result.reviews, history: recordChangeHistory(historyOf(state), review.change,
    { action: status, previousStatus: "pending", newStatus: status, at: review.reviewedAt, note: review.note, requestRef: refOf(review) }) };
}

/** Returns a decision to Pending. The earlier events stay as they were. */
export function applyReopen(state: AppState, key: string, now: () => Date = () => new Date()) {
  const entry = reviewEntries(state).find(e => e.key === key);
  if (!entry?.review) return { error: "There is no decision to change." };
  return { reviews: reopenProposal(state, key), history: recordChangeHistory(historyOf(state), entry.review.change,
    { action: "changed", previousStatus: entry.review.status, newStatus: "pending", at: now().toISOString(), note: null, requestRef: refOf(entry.review) }) };
}

/** Adds one event per decision found to be outdated. Safe to call on every render. */
export function recordOutdated(state: AppState, now: () => Date = () => new Date()): readonly ChangeHistoryEntry[] {
  return reviewEntries(state).reduce((history, { key, outdated, review, status }) => !outdated || !review ? history
    // The snapshot held by the decision is recorded, never the newer suggestion's evidence.
    : recordChangeHistory(history, review.change, { action: "outdated", previousStatus: review.status, newStatus: status,
      at: now().toISOString(), note: null, requestRef: refOf(review), eventRef: `${key}@${review.reviewedAt}` }), historyOf(state));
}

export type HistoryFilter = "all" | "accepted" | "rejected" | "needs_clarification" | "other";

export function filterHistory(history: readonly ChangeHistoryEntry[], filter: HistoryFilter, newestFirst = true) {
  const found = history.filter(e => filter === "all" || (filter === "other" ? ["changed", "outdated", "applied"].includes(e.action) : e.action === filter));
  return newestFirst ? [...found].reverse() : found;
}

/** Events are counted as recorded; proposals are counted once, by their latest event. */
export function summarize(history: readonly ChangeHistoryEntry[]) {
  const latest = [...new Map(history.map(e => [e.proposalKey, e])).values()];
  const now = (s: ReviewStatus) => latest.filter(e => e.action !== "outdated" && e.newStatus === s).length;
  return { actions: history.filter(e => e.action !== "outdated" && e.action !== "applied").length, events: history.length, proposals: latest.length,
    accepted: now("accepted"), rejected: now("rejected"), clarification: now("needs_clarification") };
}
