import { DECISION_CATEGORIES, DECISION_IDS } from "./constants";
import type { CompletenessSummary, DecisionReview, DecisionReviews, DecisionStatus } from "@/types/briefready";

const STATUSES: readonly DecisionStatus[] = ["confirmed", "unclear", "missing"];

/** Raised when decision data cannot be counted safely. `issues` lists every problem found. */
export class InvalidAnalysisError extends Error {
  constructor(readonly issues: readonly string[]) {
    super(`Invalid analysis data: ${issues.join("; ")}`);
    this.name = "InvalidAnalysisError";
  }
}

/** Reports every reason these decisions cannot be counted. Empty means valid. */
export function decisionIssues(decisions: unknown): string[] {
  if (!Array.isArray(decisions)) return ["Decisions must be a list."];
  const issues: string[] = [];
  const seen = new Map<string, number>();
  for (const review of decisions as (Partial<DecisionReview> | null | undefined)[]) {
    const id = review?.decisionId;
    if (typeof id !== "string" || !DECISION_IDS.includes(id as never)) { issues.push(`Unknown decision: ${String(id)}`); continue; }
    seen.set(id, (seen.get(id) ?? 0) + 1);
    if (!STATUSES.includes(review!.status as DecisionStatus)) { issues.push(`Invalid status for ${id}: ${String(review!.status)}`); continue; }
    const count = Array.isArray(review!.requirements) ? review!.requirements.length : -1;
    if (count < 0) issues.push(`Requirements missing for ${id}`);
    else if ((review!.status === "missing") !== (count === 0)) issues.push(`Status ${review!.status} does not match ${count} requirement(s) for ${id}`);
  }
  for (const { id } of DECISION_CATEGORIES) {
    const n = seen.get(id) ?? 0;
    if (n === 0) issues.push(`Missing decision category: ${id}`);
    else if (n > 1) issues.push(`Duplicate decision category: ${id} (${n} times)`);
  }
  return issues;
}

/**
 * Counts decision categories, never individual requirements: four requirements
 * under "Pages and features" are still one decision. Throws InvalidAnalysisError
 * instead of returning counts that would not add up to 12.
 */
export function calculateCompleteness(decisions: readonly DecisionReview[] | DecisionReviews): CompletenessSummary {
  const list = Array.isArray(decisions) ? decisions : Object.values(decisions as DecisionReviews);
  const issues = decisionIssues(list);
  if (issues.length > 0) throw new InvalidAnalysisError(issues);
  const count = (status: DecisionStatus) => list.filter(d => d.status === status).length;
  const summary = { confirmed: count("confirmed"), unclear: count("unclear"), missing: count("missing"), total: DECISION_CATEGORIES.length };
  if (summary.confirmed + summary.unclear + summary.missing !== summary.total) {
    throw new InvalidAnalysisError(["Counts do not add up to 12."]);
  }
  return summary;
}
