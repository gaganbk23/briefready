import { analysisIssues } from "./analyzeRequest";
import { DECISION_CATEGORIES } from "./constants";
import { isVerifiedQuote } from "./highlight";
import type { AnalysisResult, AppState, DecisionStatus, RequirementDetails, RequirementItem } from "@/types/briefready";

export interface QuoteView { readonly id: string; readonly text: string; readonly start: number; readonly end: number }
export interface RequirementView {
  readonly id: string;
  readonly kind: "requirement" | "exclusion";
  readonly status: DecisionStatus;
  readonly quotes: readonly QuoteView[];
  /** Why this item is uncertain. Present only for unclear items. */
  readonly warning?: string;
  /** What the item is in conflict with: the other side's quotation(s). */
  readonly conflicts: readonly string[];
  readonly note?: string;
  readonly details: readonly { readonly label: string; readonly value: string }[];
}
export interface DecisionCardView {
  readonly id: string;
  readonly number: number;
  readonly label: string;
  readonly status: DecisionStatus;
  /** Short explanation shown on the collapsed card. Empty when there is none. */
  readonly explanation: string;
  readonly requirementCount: number;
  readonly quoteCount: number;
  readonly requirements: readonly RequirementView[];
}
/** `context` is the untouched sentence around the quotation; absent if the quotation is unverified. */
export interface ConflictQuoteView extends QuoteView { readonly context?: string }
export interface ConflictStatementView {
  readonly requirementId: string;
  readonly kind: "requirement" | "exclusion";
  readonly quotes: readonly ConflictQuoteView[];
}
export interface ConflictView {
  readonly id: string;
  readonly label: string;
  readonly statements: readonly ConflictStatementView[];
  /** The analysis's own explanations, without repeats. */
  readonly explanations: readonly string[];
  /** False unless at least two statements exist and each has only verified quotations. */
  readonly complete: boolean;
}
export interface RejectedView { readonly id: string; readonly label?: string; readonly text: string; readonly reason: string }
export type EvidenceView =
  | { readonly kind: "unavailable"; readonly reason: "no_analysis" | "outdated" | "invalid"; readonly message: string }
  | {
    readonly kind: "ready";
    /** The client's text exactly as analysed. Never altered. */
    readonly request: string;
    readonly summary: { readonly confirmed: number; readonly unclear: number; readonly missing: number; readonly total: number };
    readonly cards: readonly DecisionCardView[];
    readonly conflicts: readonly ConflictView[];
    readonly rejected: readonly RejectedView[];
  };

export const MISSING_TEXT = "Your client has not specified this information yet.";
export const UNCLEAR_FALLBACK = "At least one statement is vague, tentative or in conflict, so it needs clarification.";
export const REJECTED_FALLBACK = "Supporting evidence could not be verified.";

const BREAK = /(?<!\b(?:e\.g|i\.e|vs|mr|mrs|ms|dr|rs|approx|max|min))[.!?]+(?=\s|$)|\n/gi;

/** An exact slice of the request: the sentence or line holding the range. */
function sentenceAround(request: string, start: number, end: number): string {
  let from = 0, to = request.length;
  for (const m of request.matchAll(BREAK)) {
    const after = m.index + m[0].length;
    if (after <= start) from = after;
    else if (m.index >= end) { to = m[0] === "\n" ? m.index : after; break; }
  }
  return request.slice(from, to).trim();
}

const labelOf = (id: string) => DECISION_CATEGORIES.find(c => c.id === id)?.label;

function conflictViews(analysis: AnalysisResult, all: readonly RequirementItem[]): ConflictView[] {
  return analysis.conflicts.map((group, index): ConflictView => {
    const ids = group?.requirementIds ?? [];
    const items = ids.flatMap(id => all.find(item => item.id === id) ?? []);
    const statements = items.map((item): ConflictStatementView => ({
      requirementId: item.id, kind: item.type === "exclusion" ? "exclusion" : "requirement",
      quotes: item.evidence.map(q => ({
        id: q.id, text: q.text, start: q.start, end: q.end,
        context: isVerifiedQuote(analysis.request, q) ? sentenceAround(analysis.request, q.start, q.end) : undefined,
      })),
    }));
    return {
      id: `conflict-${index + 1}`, label: labelOf(group?.decisionId) ?? "Unknown category", statements,
      explanations: [...new Set(items.flatMap(item => item.explanation ? [item.explanation] : []))],
      complete: statements.length >= 2 && statements.length === ids.length && statements.every(s => s.quotes.every(q => q.context !== undefined)),
    };
  });
}

function rejectedViews(analysis: AnalysisResult): RejectedView[] {
  return analysis.rejectedSuggestions.map(s => ({
    id: s.id, label: labelOf(s.decisionId), text: s.suggestion, reason: s.reason?.trim() || REJECTED_FALLBACK,
  }));
}

const DETAIL_LABELS: readonly [keyof RequirementDetails, string][] = [
  ["amount", "Amount"], ["party", "Who"], ["task", "Task"], ["duration", "Duration"], ["frequency", "Frequency"],
];

function requirementView(item: RequirementItem, all: readonly RequirementItem[]): RequirementView {
  const evidence = item.evidence ?? [];
  const conflicts = (item.conflictsWith ?? [])
    .map(id => all.find(other => other.id === id)?.evidence?.[0]?.text)
    .filter((text): text is string => typeof text === "string");
  return {
    id: item.id, kind: item.type === "exclusion" ? "exclusion" : "requirement", status: item.status,
    quotes: evidence.map(q => ({ id: q.id, text: q.text, start: q.start, end: q.end })),
    warning: item.status === "unclear" ? item.explanation || UNCLEAR_FALLBACK : undefined,
    conflicts,
    note: item.status === "confirmed" ? item.explanation : undefined,
    details: DETAIL_LABELS.flatMap(([key, label]) => item.details?.[key] ? [{ label, value: String(item.details[key]) }] : []),
  };
}

/**
 * Everything the Evidence Review screen shows, taken from the saved analysis and nothing else.
 * Returns "unavailable" (with a message) rather than guessing when the analysis is missing,
 * outdated for the current request, incomplete or fails its integrity checks.
 */
export function buildEvidenceView(state: Pick<AppState, "request" | "analysis">): EvidenceView {
  const analysis = state.analysis;
  if (!analysis) {
    return { kind: "unavailable", reason: "no_analysis", message: "Your request has not been reviewed yet. Go back to the Request screen and choose Review Request." };
  }
  if (analysis.request !== state.request) {
    return { kind: "unavailable", reason: "outdated", message: "Your request changed after it was reviewed, so these results are out of date. Go back and choose Review Request again." };
  }
  let issues: string[];
  try { issues = analysisIssues(analysis); } catch { issues = ["The analysis could not be read."]; }
  const { confirmed, unclear, missing, total } = analysis.completeness ?? ({} as Partial<typeof analysis.completeness>);
  if (issues.length > 0 || [confirmed, unclear, missing].some(n => typeof n !== "number") || confirmed! + unclear! + missing! !== 12 || total !== 12) {
    return { kind: "unavailable", reason: "invalid", message: "The saved results are incomplete or could not be verified. Go back and choose Review Request again." };
  }
  const all = analysis.requirements ?? [];
  const cards = DECISION_CATEGORIES.map((category, index): DecisionCardView => {
    const review = analysis.decisions[category.id];
    const requirements = (review.requirements ?? []).map(item => requirementView(item, all));
    const explanation = review.status === "missing" ? MISSING_TEXT
      : review.status === "unclear" ? review.explanation || UNCLEAR_FALLBACK
      : review.explanation ?? "";
    return {
      id: category.id, number: index + 1, label: category.label, status: review.status, explanation,
      requirementCount: requirements.length, quoteCount: (review.evidence ?? []).length, requirements,
    };
  });
  return {
    kind: "ready", request: analysis.request, summary: { confirmed: confirmed!, unclear: unclear!, missing: missing!, total: 12 }, cards,
    conflicts: conflictViews(analysis, all), rejected: rejectedViews(analysis),
  };
}
