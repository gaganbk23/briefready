import { DECISION_IDS } from "./constants";
import { calculateCompleteness } from "./completeness";
import type {
  AnalysisResult, CompletenessSummary, ConfirmedRequirement, ConflictGroup, DecisionId, DecisionReview, DecisionReviews,
  EvidenceQuote, NonEmptyArray, RejectedSuggestion, RequirementItem,
} from "@/types/briefready";

const isNonEmpty = <T>(items: readonly T[]): items is NonEmptyArray<T> => items.length > 0;
const allConfirmed = (items: NonEmptyArray<RequirementItem>): items is NonEmptyArray<ConfirmedRequirement> =>
  items.every(item => item.status === "confirmed");

/** True when the quote is non-blank and sits at exactly these positions in the source text. */
export function isExactQuote({ text, start, end }: EvidenceQuote, sourceText: string): boolean {
  return Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end <= sourceText.length
    && text.trim() !== "" && sourceText.slice(start, end) === text;
}

/** No items: missing. Any unclear (including conflicting) item: unclear. Otherwise confirmed. */
export function reviewDecision<Id extends DecisionId>(
  decisionId: Id, allItems: readonly RequirementItem[], explanation?: string,
): DecisionReview<Id> {
  const requirements = allItems.filter(item => item.decisionId === decisionId);
  const evidence = requirements.flatMap(item => item.evidence);
  if (!isNonEmpty(requirements) || !isNonEmpty(evidence)) {
    return { decisionId, explanation, status: "missing", requirements: [], evidence: [] };
  }
  return allConfirmed(requirements)
    ? { decisionId, explanation, status: "confirmed", requirements, evidence }
    : { decisionId, explanation, status: "unclear", requirements, evidence };
}

/** Counts decision categories, never individual requirements. Throws on invalid decisions. */
export function getCompleteness(decisions: DecisionReviews): CompletenessSummary {
  return calculateCompleteness(DECISION_IDS.map(id => decisions[id]));
}

/** Groups requirements that point at each other as conflicting. Both quotations stay on the items. */
export function findConflicts(requirements: readonly RequirementItem[]): ConflictGroup[] {
  const ids = new Set(requirements.map(item => item.id));
  const parent = new Map<string, string>();
  const root = (id: string): string => { const p = parent.get(id); return p === undefined || p === id ? id : root(p); };
  const linked = new Set<string>();
  for (const item of requirements) {
    for (const other of item.conflictsWith ?? []) {
      if (!ids.has(other)) continue;
      linked.add(item.id).add(other);
      parent.set(root(item.id), root(other));
    }
  }
  const groups = new Map<string, RequirementItem[]>();
  for (const item of requirements.filter(i => linked.has(i.id))) {
    groups.set(root(item.id), [...(groups.get(root(item.id)) ?? []), item]);
  }
  return [...groups.values()].map(items => ({
    decisionId: items[0]!.decisionId,
    requirementIds: items.map(item => item.id),
    evidence: items.flatMap(item => item.evidence),
  }));
}

function assertValidEvidence(request: string, requirements: readonly RequirementItem[]): void {
  const ids = new Set<string>();
  const claim = (id: string) => {
    if (ids.has(id)) throw new Error(`Duplicate ID: ${id}`);
    ids.add(id);
  };
  for (const item of requirements) {
    claim(item.id);
    if (!DECISION_IDS.includes(item.decisionId)) throw new Error(`Unknown decision on requirement ${item.id}`);
    if (item.evidence.length === 0) throw new Error(`No evidence for requirement ${item.id}`);
    for (const quote of item.evidence) {
      claim(quote.id);
      if (quote.requirementId !== item.id || quote.source !== "request" || !isExactQuote(quote, request)) {
        throw new Error(`Invalid evidence ${quote.id} for requirement ${item.id}`);
      }
    }
  }
}

interface AnalysisInput {
  readonly request: string;
  readonly requirements: readonly RequirementItem[];
  readonly rejectedSuggestions?: readonly RejectedSuggestion[];
  readonly explanations?: Partial<Record<DecisionId, string>>;
  readonly createdAt: string;
}

/**
 * Assembles already-extracted requirements into a result. It extracts nothing.
 * Reviews, evidence and counts are all derived here so they cannot disagree.
 * Throws if any evidence does not match the request.
 */
export function createAnalysisResult(
  { request, requirements, rejectedSuggestions = [], explanations = {}, createdAt }: AnalysisInput,
): AnalysisResult {
  assertValidEvidence(request, requirements);
  const decisions = Object.fromEntries(
    DECISION_IDS.map(id => [id, reviewDecision(id, requirements, explanations[id])]),
  ) as DecisionReviews;
  return {
    request, decisions, requirements, rejectedSuggestions, createdAt,
    evidence: requirements.flatMap(item => item.evidence),
    exclusions: requirements.filter(item => item.type === "exclusion" && item.status === "confirmed"),
    unclearRequirements: requirements.filter(item => item.status === "unclear"),
    missingDecisions: DECISION_IDS.filter(id => decisions[id].status === "missing"),
    conflicts: findConflicts(requirements),
    completeness: getCompleteness(decisions),
  };
}
