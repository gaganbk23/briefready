import { generateDeliverablesChecklist, ruledOut } from "./checklist";
import { generateProjectBrief } from "./projectBrief";
import { currentAnalysis } from "./workflow";
import type { AppliedChange, AppState, ArchivedChecklistItem, BriefEntry, ChecklistCompletion, ChecklistItem, ProjectBrief } from "../types/briefready";

/*
 * Nothing extra is stored: the checklist and its archive are replayed from the request's own items,
 * the recorded applications and the saved ticks. Running it again gives the same result.
 */

const SOURCES = ["deliverables", "pages_features", "responsibilities"];
const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export interface SyncedChecklist {
  readonly items: readonly ChecklistItem[];
  readonly archived: readonly ArchivedChecklistItem[];
  /** Applied changes whose deliverable could not be found in the brief. */
  readonly failures: readonly string[];
}

const tick = (item: ChecklistItem, done: readonly ChecklistCompletion[]): ChecklistItem =>
  ({ ...item, completed: done.some(d => d.requirementId === item.requirementId && d.quotation === item.quotation) });

function itemFrom(entry: BriefEntry, a: AppliedChange, previous: string | null): ChecklistItem | null {
  if (entry.type !== "requirement" || entry.reason || !entry.evidence.length) return null;
  const picked = entry.picked?.[0];
  const text = picked ? `${picked.questionText} Answer: ${entry.evidence[0]!.text}` : entry.evidence[0]!.text;
  // From a reply, only work addressed to us belongs under responsibilities.
  if (entry.decisionId === "responsibilities" && !/^\s*(?:please\b|you(?:['’]ll| will| should| need to)\b)/i.test(text)) return null;
  return { id: `CHK-${entry.requirementId}`, requirementId: entry.requirementId, decisionId: entry.decisionId, requirement: text,
    quotation: text, requestRef: entry.requestRef, evidence: entry.evidence, completed: false, needsReview: previous !== null,
    fromReply: true, appliedId: a.id, proposalId: a.change.id, previous };
}

export function syncDeliverablesChecklist(existingChecklist: readonly ChecklistItem[], updatedProjectBrief: ProjectBrief,
  appliedChanges: readonly AppliedChange[], done: readonly ChecklistCompletion[] = []): SyncedChecklist {
  let items = existingChecklist.map(i => tick(i, done));
  const archived: ArchivedChecklistItem[] = [], failures: string[] = [], seen = new Set<string>();
  const entries = updatedProjectBrief.sections.filter(s => SOURCES.includes(s.decisionId)).flatMap(s => [...s.confirmed, ...s.unclear]);
  const archive = (item: ChecklistItem, a: AppliedChange, reason: ArchivedChecklistItem["reason"]) =>
    archived.push({ ...item, reason, archivedBy: a.id, archivedProposalId: a.change.id, archivedAt: a.appliedAt,
      archiveEvidence: a.change.replyEvidence });

  for (const a of appliedChanges) {
    const c = a.change;
    if (seen.has(a.id) || !updatedProjectBrief.appliedChanges?.includes(a.id) || c.conflict || c.changeType === "reaffirmed") continue;
    seen.add(a.id);
    const id = `${c.replyId}-${c.id}`, entry = entries.find(e => e.requirementId === id);
    const old = items.filter(i => c.requirementIds.includes(i.requirementId));
    if (c.changeType === "new_exclusion" || c.changeType === "removed_requirement" || c.proposedValue.startsWith("Ruled out:")) {
      const exclusion = updatedProjectBrief.exclusions.find(e => e.requirementId === id);
      const contradicted = exclusion && ruledOut({ ...updatedProjectBrief, exclusions: [exclusion] });
      const gone = items.filter(i => old.includes(i) || contradicted?.({ evidence: i.evidence } as BriefEntry));
      gone.forEach(i => archive(i, a, "removed"));
      items = items.filter(i => !gone.includes(i));
      continue;
    }
    // An indefinite answer replaces nothing and creates no task.
    if (c.proposedStatus !== "confirmed") continue;
    if (!entry) { if (SOURCES.includes(c.decisionId)) failures.push(c.proposedValue); continue; }
    const next = itemFrom(entry, a, old.length ? old.map(i => i.requirement).join("; ") : null);
    // Same work in the same words: the item and its tick stay as they are.
    if (next && old.length === 1 && norm(old[0]!.requirement) === norm(next.requirement)) continue;
    old.forEach(i => archive(i, a, "replaced"));
    items = items.filter(i => !old.includes(i));
    if (next && !items.some(i => norm(i.requirement) === norm(next.requirement))) items.push(tick(next, done));
  }
  return { items, archived, failures };
}

export function checklistFor(state: AppState): SyncedChecklist {
  const analysis = currentAnalysis(state);
  if (!analysis || !state.projectBrief) return { items: [], archived: [], failures: [] };
  const base = generateProjectBrief(analysis), done = Array.isArray(state.checklist) ? state.checklist : [];
  return syncDeliverablesChecklist(generateDeliverablesChecklist(base, analysis.requirements, done), state.projectBrief,
    (state.applications ?? []).filter(a => a.requestRef === base.requestRef), done);
}

/** What one Apply did to the checklist. */
export function checklistChanges(before: SyncedChecklist, after: SyncedChecklist) {
  const had = new Set(before.items.map(i => i.id)), gone = after.archived.slice(before.archived.length);
  const added = after.items.filter(i => !had.has(i.id));
  const updated = added.filter(i => i.previous != null).length;
  return { added: added.length - updated, updated, archived: gone.filter(i => i.reason === "removed").length, failures: after.failures };
}
