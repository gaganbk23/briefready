import { originalOf } from "./briefEdits";
import type { BriefEntry, ChecklistCompletion, ChecklistItem, ProjectBrief, RequirementItem } from "../types/briefready";

/** Priority order: a deliverable found in two categories is listed under the first. */
const SOURCES = ["deliverables", "pages_features", "responsibilities"] as const;
const norm = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
const overlaps = (a: BriefEntry, b: BriefEntry) => a.evidence.some(x => b.evidence.some(y => x.start < y.end && y.start < x.end));

const words = (text: string) => ` ${norm(text).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
/** The same wording also ruled out is an unresolved contradiction, even if the analysis did not link the two. */
export function ruledOut(brief: ProjectBrief) {
  const excluded = brief.exclusions.map(e => words(originalOf(e)));
  return (entry: BriefEntry) => excluded.some(text => text.includes(words(entry.evidence[0]?.text ?? "")));
}

/**
 * Items come only from the brief's verified Confirmed entries; notes and edits are never read.
 * `requirements` is used only to find tasks the client assigned to the provider.
 */
export function generateDeliverablesChecklist(brief: ProjectBrief, requirements: readonly RequirementItem[] = [], done: readonly ChecklistCompletion[] = []): ChecklistItem[] {
  const blocked = new Set([...brief.sections.flatMap(s => s.unclear), ...brief.exclusions].map(e => e.requirementId));
  const kept: BriefEntry[] = [];
  const contradicted = ruledOut(brief);
  return SOURCES.flatMap(id => brief.sections.find(s => s.decisionId === id)?.confirmed ?? []).flatMap((entry): ChecklistItem[] => {
    const { requirementId, decisionId } = entry;
    if (blocked.has(requirementId) || entry.type !== "requirement" || entry.reason || !entry.evidence.length
      || !entry.evidence.every(q => q.requirementId === requirementId && q.source === "request")) return [];
    if (decisionId === "responsibilities" && requirements.find(r => r.id === requirementId)?.details?.party !== "provider") return [];
    const quotation = originalOf(entry), requirement = entry.evidence[0]!.text;
    if (contradicted(entry)) return [];
    if (kept.some(k => k.requirementId === requirementId || norm(originalOf(k)) === norm(quotation))) return [];
    const covering = kept.filter(k => k.decisionId !== decisionId && overlaps(k, entry));
    // Skip only if every part of this wording is already listed; extra work keeps it.
    if (covering.length && norm(requirement).split(/,|\band\b/).every(part => covering.some(k => k.evidence.some(q => part.includes(norm(q.text)))))) return [];
    kept.push(entry);
    const exact = done.some(d => d.requirementId === requirementId && d.quotation === quotation);
    return [{
      id: `CHK-${requirementId}`, requirementId, decisionId, requirement, quotation,
      requestRef: entry.requestRef, evidence: entry.evidence, completed: exact,
      needsReview: !exact && done.some(d => d.requirementId === requirementId || (d.decisionId === decisionId && d.quotation === quotation)),
    }];
  });
}

const sameAs = (item: ChecklistItem) => (d: ChecklistCompletion) =>
  d.requirementId === item.requirementId || (d.decisionId === item.decisionId && d.quotation === item.quotation);

/** Changes only this item's record. It never touches the requirement or its status. */
export function setCompletion(done: readonly ChecklistCompletion[], item: ChecklistItem, completed: boolean, now = new Date().toISOString()): ChecklistCompletion[] {
  const others = done.filter(d => !sameAs(item)(d));
  const { requirementId, decisionId, quotation } = item;
  return completed ? [...others, { requirementId, decisionId, quotation, completedAt: now }] : others;
}

/** Completed tasks whose requirement has since changed or gone. */
export const staleCompletions = (done: readonly ChecklistCompletion[], items: readonly ChecklistItem[]) =>
  done.filter(d => !items.some(item => sameAs(item)(d)));

export function checklistProgress(items: readonly ChecklistItem[]) {
  const total = items.length, completed = items.filter(i => i.completed).length;
  return { total, completed, remaining: total - completed, percent: total ? Math.floor((completed / total) * 100) : 0 };
}
