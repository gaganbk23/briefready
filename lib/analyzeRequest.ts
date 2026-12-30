import { isExactQuote, createAnalysisResult } from "./analysisResult";
import { calculateCompleteness, decisionIssues } from "./completeness";
import { DECISION_IDS } from "./constants";
import { prepareAnalysisInput } from "./analysisInput";
import { classifyDecisions, vagueCandidates } from "./classification";
import { detectRequirements } from "./detection";
import { validateRequest } from "./request";
import type { AnalysisResult, RejectedSuggestion } from "@/types/briefready";

export type AnalysisErrorCode = "invalid_request" | "invalid_analysis";

/** Validation or processing failure. `message` is safe to show to the user. */
export class AnalysisError extends Error {
  constructor(readonly code: AnalysisErrorCode, message: string, readonly issues: readonly string[] = []) {
    super(message);
    this.name = "AnalysisError";
  }
}

export interface AnalyzeOptions {
  /** Clock for the timestamp. The only input that may differ between runs. */
  readonly now?: () => Date;
  /** Suggestions with no client quotation behind them. They are kept out of the requirements. */
  readonly suggestions?: readonly RejectedSuggestion[];
}

/** Every problem that makes a result unsafe to show. Empty means valid. Accepts untrusted (e.g. stored) data. */
export function analysisIssues(value: unknown): string[] {
  const r = value as Partial<AnalysisResult> | null;
  if (typeof r !== "object" || r === null) return ["Analysis is not an object."];
  if (typeof r.request !== "string") return ["Analysis has no original request."];
  if (typeof r.createdAt !== "string" || Number.isNaN(Date.parse(r.createdAt))) return ["Analysis has no valid timestamp."];
  if (typeof r.decisions !== "object" || r.decisions === null || !Array.isArray(r.requirements)
    || !Array.isArray(r.evidence) || !Array.isArray(r.rejectedSuggestions)
    || !Array.isArray(r.exclusions) || !Array.isArray(r.unclearRequirements) || !Array.isArray(r.missingDecisions)
    || !Array.isArray(r.conflicts) || typeof r.completeness !== "object" || r.completeness === null) {
    return ["Analysis is incomplete."];
  }
  const request = r.request;
  const decisions = r.decisions as Record<string, AnalysisResult["decisions"][keyof AnalysisResult["decisions"]]>;
  const issues: string[] = [];
  if (Object.keys(decisions).join() !== DECISION_IDS.join()) issues.push("Decisions are not the 12 categories in order.");
  const list = DECISION_IDS.map(id => decisions[id]);
  const bad = decisionIssues(list);
  issues.push(...bad);
  if (list.some((d, i) => d?.decisionId !== DECISION_IDS[i])) issues.push("A decision is filed under the wrong category.");
  if (bad.length === 0) {
    try {
      const counts = calculateCompleteness(list);
      const c = r.completeness!;
      if (c.confirmed !== counts.confirmed || c.unclear !== counts.unclear || c.missing !== counts.missing || c.total !== 12) {
        issues.push("Completeness counts do not match the decisions.");
      }
    } catch { /* already reported by decisionIssues */ }
  }
  const ids = new Set<string>();
  for (const item of r.requirements) {
    if (ids.has(item.id)) issues.push(`Duplicate requirement ${item.id}.`);
    ids.add(item.id);
    if (!Array.isArray(item.evidence) || item.evidence.length === 0) { issues.push(`Requirement ${item.id} has no evidence.`); continue; }
    if (item.status !== "confirmed" && item.status !== "unclear") issues.push(`Requirement ${item.id} has an invalid status.`);
    for (const q of item.evidence) {
      if (q.requirementId !== item.id || q.source !== "request" || !isExactQuote(q, request)) {
        issues.push(`Evidence ${q.id} does not match the original request.`);
      }
    }
  }
  const inDecisions = list.flatMap(d => d?.requirements ?? []).map(item => item.id).sort().join();
  if (inDecisions !== [...ids].sort().join()) issues.push("Decision requirements do not match the requirement list.");
  if (r.rejectedSuggestions.some(s => ids.has(s.id))) issues.push("A rejected suggestion is also an accepted requirement.");
  return issues;
}

/**
 * The whole local analysis, in order: validate, prepare, detect (12 detectors),
 * verify evidence and classify, count, assemble, re-verify. Deterministic: the
 * same request gives the same result apart from `createdAt`. No AI, no network.
 * The request is only ever read; it is never altered.
 */
export function analyzeRequest(originalRequest: string, { now = () => new Date(), suggestions = [] }: AnalyzeOptions = {}): AnalysisResult {
  const validation = validateRequest(originalRequest);
  if (!validation.valid) throw new AnalysisError("invalid_request", validation.message);

  try {
    const input = prepareAnalysisInput(originalRequest);
    if (input.original !== originalRequest) throw new Error("The original request was altered during preparation.");

    const candidates = detectRequirements(originalRequest);
    const { decisions, requirements, rejectedSuggestions } = classifyDecisions({
      request: originalRequest, requirements: [...candidates, ...vagueCandidates(originalRequest, candidates)],
      rejectedSuggestions: suggestions,
    });
    const completeness = calculateCompleteness(decisions);
    const explanations = Object.fromEntries(decisions.map(d => [d.decisionId, d.explanation]));
    const result = createAnalysisResult({ request: originalRequest, requirements, rejectedSuggestions, explanations, createdAt: now().toISOString() });

    const issues = analysisIssues(result);
    if (issues.length > 0 || JSON.stringify(result.completeness) !== JSON.stringify(completeness)) {
      throw new AnalysisError("invalid_analysis", "The analysis failed its own checks.", issues);
    }
    return result;
  } catch (error) {
    if (error instanceof AnalysisError) throw error;
    const detail = error instanceof Error ? error.message : "Unknown error.";
    throw new AnalysisError("invalid_analysis", `The analysis could not be completed. ${detail}`, [detail]);
  }
}
