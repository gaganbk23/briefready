import { ALREADY_PRESENT, applyAcceptedChanges, buildBrief } from "./apply";
import { isExactQuote } from "./analysisResult";
import { generateProjectBrief } from "./projectBrief";
import { currentAnalysis } from "./workflow";
import type { AppState, ProposalReview, ProposedChange, ReviewStatus } from "../types/briefready";

/*
 * Review decisions are stored beside the proposals, never inside them. Each record keeps a copy of
 * what was reviewed, so it survives a regenerated or removed suggestion. The brief is never touched.
 */

export interface ReviewEntry {
  readonly key: string;
  readonly change: ProposedChange;
  readonly status: ReviewStatus;
  readonly review: ProposalReview | null;
  /** The suggestion is still produced by the saved reply and the current request. */
  readonly current: boolean;
  /** A decision exists, but what it was made on has since changed or gone. */
  readonly outdated: boolean;
}

export const keyOf = (c: Pick<ProposedChange, "replyId" | "id">) => `${c.replyId}/${c.id}`;

const fingerprint = (c: ProposedChange, requestRef: string) => JSON.stringify([requestRef, c.changeType, c.decisionId,
  c.requirementIds, c.previousValue, c.proposedValue, c.proposedStatus, c.conflict,
  c.replyEvidence.map(e => [e.start, e.end, e.text]), c.answers.map(a => [a.snapshotId, a.questionId, a.optionLabel, a.optionText, a.response])]);

export function currentSets(state: AppState) {
  const analysis = currentAnalysis(state);
  if (!analysis) return [];
  const requestRef = generateProjectBrief(analysis).requestRef;
  return (state.proposalSets ?? []).flatMap(set => {
    const reply = state.clientReplies?.find(r => r.id === set.replyId && r.updatedAt === set.replyUpdatedAt);
    return reply && set.requestRef === requestRef ? [{ set, reply }] : [];
  });
}

const records = (state: AppState): readonly ProposalReview[] =>
  Array.isArray(state.reviews) ? state.reviews.filter(r => r?.change?.id) : [];

/** Current suggestions in their original order, then decisions whose suggestion no longer exists. */
export function reviewEntries(state: AppState): ReviewEntry[] {
  const saved = new Map(records(state).map(r => [keyOf(r.change), r]));
  const live = currentSets(state).flatMap(({ set }) => set.proposals.map((change): ReviewEntry => {
    const key = keyOf(change), review = saved.get(key) ?? null;
    saved.delete(key);
    const outdated = review !== null && review.fingerprint !== fingerprint(change, set.requestRef);
    return { key, change, review, outdated, current: true, status: review && !outdated ? review.status : "pending" };
  }));
  return [...live, ...[...saved].map(([key, review]): ReviewEntry =>
    ({ key, review, change: review.change, status: review.status, current: false, outdated: true }))];
}

/** Accepted and still valid: the only input Part 7C should apply. */
export const approvedChanges = (state: AppState): ProposedChange[] => reviewEntries(state)
  .filter(e => e.status === "accepted" && !e.outdated && !acceptBlocker(state, e.key)).map(e => e.change);

function evidenceValid(state: AppState, c: ProposedChange): boolean {
  const found = currentSets(state).find(s => s.set.replyId === c.replyId);
  if (!found || !c.replyEvidence.length) return false;
  return c.replyEvidence.every(e => e.replyId === c.replyId && e.text !== "" && found.reply.text.slice(e.start, e.end) === e.text)
    && c.originalEvidence.every(q => isExactQuote(q, state.request))
    && c.answers.every(a => {
      const question = state.frozenLists?.find(l => l.id === a.snapshotId)?.questions.find(q => q.id === a.questionId);
      return !!question && question.text === a.questionText
        && (a.optionText === null || !!question.answerOptions?.some(o => o.optionLabel === a.optionLabel && o.optionValue === a.optionText));
    });
}

const samePoint = (a: ProposedChange, b: ProposedChange) => a.requirementIds.some(id => b.requirementIds.includes(id))
  || (a.decisionId === b.decisionId && (a.decisionId === "deadline" || a.decisionId === "budget"));

/** Why this suggestion cannot be accepted, or null when it can. */
export function acceptBlocker(state: AppState, key: string): string | null {
  const entries = reviewEntries(state), entry = entries.find(e => e.key === key);
  if (!entry?.current) return "This suggestion no longer exists.";
  const c = entry.change;
  if (!evidenceValid(state, c)) return "Its supporting evidence could not be verified.";
  if (c.conflict || c.changeType === "conflict_clarification") return "The conflict is unresolved. Confirm with your client first.";
  const clash = entries.some(e => e.key !== key && e.status === "accepted" && !e.outdated
    && samePoint(c, e.change) && e.change.proposedValue !== c.proposedValue);
  if (clash) return "A different change for the same point is already accepted. Change that decision first.";
  // Ask the apply step itself, so the button never offers something it would then skip.
  const analysis = currentAnalysis(state)!;
  const trial = applyAcceptedChanges(buildBrief(analysis, state.applications), [{ id: key, change: c, status: "accepted", blocker: null }]);
  return trial.skipped.find(s => s.reason === ALREADY_PRESENT)?.reason ?? null;
}

export type ReviewResult = { readonly reviews: readonly ProposalReview[] } | { readonly error: string };

export function reviewProposal(state: AppState, key: string, status: Exclude<ReviewStatus, "pending">,
  note = "", now: () => Date = () => new Date()): ReviewResult {
  const entry = reviewEntries(state).find(e => e.key === key);
  if (!entry?.current) return { error: "This suggestion no longer exists." };
  if (entry.review && (entry.outdated || entry.status !== "pending"))
    return { error: "This suggestion already has a decision. Select Change decision first." };
  const blocker = status === "accepted" ? acceptBlocker(state, key) : null;
  if (blocker) return { error: blocker };
  const set = currentSets(state).find(s => s.set.replyId === entry.change.replyId)!.set;
  return { reviews: [...records(state), { status, reviewedAt: now().toISOString(), note: note.trim() || null,
    change: entry.change, fingerprint: fingerprint(entry.change, set.requestRef) }] };
}

/** Removes one decision. The screen asks for confirmation before calling this. */
export const reopenProposal = (state: AppState, key: string): readonly ProposalReview[] =>
  records(state).filter(r => keyOf(r.change) !== key);
