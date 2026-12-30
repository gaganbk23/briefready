import { findConflicts, isExactQuote } from "./analysisResult";
import { DECISION_CATEGORIES } from "./constants";
import type { AnalysisResult, BriefEntry, BriefSection, EvidenceQuote, ProjectBrief, RequirementItem } from "../types/briefready";

export const MISSING_TEXT = "To be confirmed — Not specified by the client.";

/** FNV-1a: a short, stable reference so the request is not copied into the brief. */
const hash = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, "0");
};

/** Pure and deterministic. Every entry is re-verified against the analysed request. */
export function generateProjectBrief(analysis: AnalysisResult): ProjectBrief {
  if (!analysis || typeof analysis.request !== "string" || !analysis.request.trim() || !Array.isArray(analysis.requirements)) {
    throw new Error("There is no analysis to build a brief from. Review the request again.");
  }
  const { request, requirements, createdAt } = analysis;
  const conflicted = new Set<string>([
    ...[...(analysis.conflicts ?? []), ...findConflicts(requirements)].flatMap(c => c.requirementIds),
    ...requirements.flatMap(r => r.conflictsWith?.length ? [r.id, ...r.conflictsWith] : []),
  ]);
  const warnings: string[] = [];
  const exclusions: BriefEntry[] = [];
  const requestRef = `REQ-${hash(request)}`;

  const sections: BriefSection[] = DECISION_CATEGORIES.map(({ id, label }) => {
    const confirmed: BriefEntry[] = [];
    const unclear: BriefEntry[] = [];
    let rejected = 0, excluded = 0;
    for (const item of requirements.filter(r => r.decisionId === id)) {
      const quotes: readonly EvidenceQuote[] = item.evidence ?? [];
      if (!quotes.length || !quotes.every(q => q.requirementId === item.id && q.source === "request" && isExactQuote(q, request))) {
        rejected++;
        warnings.push(`${label}: requirement ${item.id} was left out because its quotation could not be verified.`);
        continue;
      }
      const entry: BriefEntry = {
        requirementId: item.id, decisionId: id, type: item.type, requestRef,
        evidence: quotes.filter((q, i) => quotes.findIndex(o => o.start === q.start && o.end === q.end) === i),
      };
      if (item.status !== "confirmed" || conflicted.has(item.id)) {
        unclear.push({ ...entry, reason: reasonFor(item, conflicted.has(item.id)) });
      } else if (item.type === "exclusion") { exclusions.push(entry); excluded++; }
      else confirmed.push(entry);
    }
    const status = unclear.length || rejected ? "unclear" : confirmed.length || excluded ? "confirmed" : "missing";
    return { decisionId: id, title: id === "goal" ? "Project Goal" : id === "audience" ? "Target Audience" : titleCase(label), status, confirmed, unclear };
  });

  const entries = [...sections.flatMap(s => [...s.confirmed, ...s.unclear]), ...exclusions];
  return {
    id: `BRIEF-${hash(request + createdAt)}`, requestRef, generatedAt: createdAt, sections, exclusions,
    missing: sections.filter(s => s.status === "missing").map(s => s.decisionId),
    addedByUs: [], evidenceRefs: entries.flatMap(e => e.evidence.map(q => q.id)), warnings,
  };
}

const titleCase = (label: string) => label.replace(/\b(?!of\b|and\b)[a-z]/g, c => c.toUpperCase());
const reasonFor = (item: RequirementItem, conflict: boolean) =>
  conflict ? `Conflicts with another statement.${item.explanation ? ` ${item.explanation}` : ""}`
    : item.explanation ?? "The wording is not definite enough to treat as agreed.";
