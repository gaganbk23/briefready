import { createAnalysisResult, isExactQuote, reviewDecision } from "./analysisResult";
import { DECISION_IDS } from "./constants";
import { detectRequirements } from "./detection";
import { detect, type Candidate } from "./detection/shared";
import type {
  AnalysisResult, DecisionId, DecisionReview, EvidenceQuote, NonEmptyArray, RejectedSuggestion, RequirementItem,
} from "@/types/briefready";

export interface ClassificationInput {
  readonly request: string;
  /** Candidates with their quotations and any conflict IDs. */
  readonly requirements: readonly RequirementItem[];
  readonly rejectedSuggestions?: readonly RejectedSuggestion[];
}
export interface Classification {
  /** Always 12, in the fixed decision order. */
  readonly decisions: readonly DecisionReview[];
  /** Verified items only, with final statuses. */
  readonly requirements: readonly RequirementItem[];
  readonly rejectedSuggestions: readonly RejectedSuggestion[];
  /** Candidates dropped because no quotation could be verified. */
  readonly discardedIds: readonly string[];
}

const RELATIVE_DATE = /\b(?:next|this|coming) (?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|week|month|quarter|year)\b|\b(?:tomorrow|today)\b|\b(?:by|before) (?:mon|tues|wednes|thurs|fri|satur|sun)day\b/i;

function unclear(item: RequirementItem, reason: string, conflictsWith = item.conflictsWith): RequirementItem {
  const explanation = item.status === "unclear" && item.explanation ? item.explanation : reason;
  return { ...item, status: "unclear", explanation, conflictsWith };
}

export function classifyDecisions({ request, requirements, rejectedSuggestions = [] }: ClassificationInput): Classification {
  const kept = new Map<string, RequirementItem>();
  const discardedIds: string[] = [];
  for (const item of requirements) {
    const [first, ...rest] = item.evidence.filter(q =>
      q.requirementId === item.id && q.source === "request" && isExactQuote(q, request));
    if (!first || !DECISION_IDS.includes(item.decisionId)) { discardedIds.push(item.id); continue; }
    const evidence: NonEmptyArray<EvidenceQuote> = [first, ...rest];
    let checked: RequirementItem = { ...item, evidence };
    if (evidence.length < item.evidence.length) checked = unclear(checked, "Some quotations failed verification.");
    if (item.conflictsWith?.length) checked = unclear(checked, "Conflicts with another statement.");
    if (item.decisionId === "deadline" && evidence.some(q => RELATIVE_DATE.test(q.text))) {
      checked = unclear(checked, "Relative date: the calendar date is not fixed.");
    }
    // The same candidate supplied twice counts once, and the cautious copy wins.
    if (kept.get(item.id)?.status !== "unclear") kept.set(item.id, checked);
  }

  // Both sides of a conflict are unclear and point at each other.
  const items = [...kept.values()].map(item => {
    const linked = [...kept.values()].filter(other => other.id !== item.id
      && (item.conflictsWith?.includes(other.id) || other.conflictsWith?.includes(item.id))).map(other => other.id);
    return linked.length ? unclear(item, "Conflicts with another statement.", linked) : item;
  });

  const decisions = DECISION_IDS.map(id => {
    const own = items.filter(item => item.decisionId === id);
    const notes = own.filter(item => item.status === "unclear").map(item => item.explanation);
    const explanation = own.length === 0 ? "No supporting quotation found in the request."
      : notes.length ? [...new Set(notes)].join(" ")
      : own.every(item => item.type === "exclusion") ? "Explicitly excluded by the client." : undefined;
    return reviewDecision(id, items, explanation);
  });
  return {
    decisions, requirements: items, discardedIds,
    rejectedSuggestions: rejectedSuggestions.map(s => ({ ...s, reason: s.reason ?? "Not supported by a client quotation." })),
  };
}

/** Vague phrases the detectors pass over. Only ever Unclear, and only for an otherwise empty decision. */
const VAGUE: readonly [DecisionId, RegExp][] = [
  ["deadline", /\b(?:within a reasonable time(?:frame)?|(?:need|want) (?:it|this) later)\b/gi],
  ["budget", /\b(?:affordable|cost[- ]effective)\b/gi],
  ["design", /\b(?:(?:look|be) professional|professional[- ]looking)\b/gi],
];

export function vagueCandidates(request: string, found: readonly RequirementItem[]): RequirementItem[] {
  return VAGUE.filter(([id]) => !found.some(item => item.decisionId === id)).flatMap(([id, pattern]) =>
    detect(request, id, clauses => clauses.flatMap(clause => [...clause.text.matchAll(pattern)].map((m): Candidate => ({
      start: clause.start + m.index, end: clause.start + m.index + m[0].length, type: "requirement",
      key: m[0].toLowerCase(), doubt: "Vague wording: no specific requirement is stated.",
    })))));
}

/** The full pipeline: detect, classify, assemble. The request is treated purely as data. */
export function analyseRequest(request: string, createdAt: string, suggestions: readonly RejectedSuggestion[] = []): AnalysisResult {
  const found = detectRequirements(request);
  const { decisions, requirements, rejectedSuggestions } = classifyDecisions({
    request, requirements: [...found, ...vagueCandidates(request, found)], rejectedSuggestions: suggestions,
  });
  const explanations = Object.fromEntries(decisions.map(d => [d.decisionId, d.explanation]));
  return createAnalysisResult({ request, requirements, rejectedSuggestions, explanations, createdAt });
}
