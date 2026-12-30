import { DECISION_CATEGORIES } from "./constants";
import { generateProjectBrief } from "./projectBrief";
import type { AnalysisResult, AppliedChange, BriefEntry, BriefSection, EvidenceQuote, ProjectBrief, ProposedChange, ReviewStatus } from "../types/briefready";

export interface Candidate { readonly id: string; readonly change: ProposedChange; readonly status: ReviewStatus; readonly blocker: string | null }
export interface Skipped { readonly id: string; readonly value: string; readonly reason: string }
export interface ApplyResult { readonly brief: ProjectBrief; readonly applied: readonly Candidate[]; readonly skipped: readonly Skipped[] }

export const ALREADY_PRESENT = "It is already in the brief.";
/** A selected option that rules something out must never be listed as wanted work. */
const NEGATIVE = /^\s*(?:no\b|not (?:needed|required|wanted|include))/i;
const NEEDS_TARGET = ["updated_requirement", "removed_requirement", "changed_deadline", "changed_budget", "changed_responsibility", "reaffirmed"];

function problem(p: Candidate): string | null {
  const c = p.change;
  if (p.status !== "accepted") return "It has not been accepted.";
  if (p.blocker) return p.blocker;
  if (!c.id || !DECISION_CATEGORIES.some(d => d.id === c.decisionId)) return "Its ID or decision category is not valid.";
  if (c.conflict || c.changeType === "conflict_clarification") return "The conflict is unresolved.";
  if (!c.replyEvidence.length || c.replyEvidence.some(e => e.source !== "reply" || e.replyId !== c.replyId || !e.text.trim())
    || c.originalEvidence.some(q => q.source !== "request")) return "Its evidence cannot be traced to the request or reply.";
  if (c.answers.some(a => !a.snapshotId || !a.questionId || !a.questionNumber || !(a.optionText ?? a.response)?.trim()
    || (a.optionText !== null && !a.optionLabel))) return "The numbered answer reference is incomplete.";
  if (c.answers.some(a => NEGATIVE.test(a.optionText ?? ""))) return "The selected answer rules something out, so it cannot be placed automatically.";
  return null;
}

/** Pure: returns a new brief and changes neither argument. */
export function applyAcceptedChanges(projectBrief: ProjectBrief, proposals: readonly Candidate[]): ApplyResult {
  let brief = projectBrief;
  const applied: Candidate[] = [], skipped: Skipped[] = [];
  for (const p of proposals) {
    const c = p.change;
    const skip = (reason: string) => void skipped.push({ id: p.id, value: c.proposedValue, reason });
    if (brief.appliedChanges?.includes(p.id)) { skip("Already applied."); continue; }
    const reason = problem(p);
    if (reason) { skip(reason); continue; }

    const targets = new Set(c.requirementIds);
    const all = [...brief.sections.flatMap(s => [...s.confirmed, ...s.unclear]), ...brief.exclusions];
    const found = all.filter(e => targets.has(e.requirementId));
    if ((targets.size && found.length !== targets.size) || (!targets.size && NEEDS_TARGET.includes(c.changeType))) {
      skip("The requirement it changes could not be found in the brief. It may already have been changed."); continue;
    }

    const requirementId = `${c.replyId}-${c.id}`;
    const quotes: EvidenceQuote[] = c.answers.length
      ? c.answers.map((a, i) => ({ id: `${requirementId}-q${i + 1}`, requirementId, source: "reply", text: (a.optionText ?? a.response)!,
          start: c.replyEvidence[i]?.start ?? c.replyEvidence[0]!.start, end: c.replyEvidence[i]?.end ?? c.replyEvidence[0]!.end }))
      : c.replyEvidence.map(e => ({ id: `${requirementId}-${e.id}`, requirementId, source: "reply", text: e.text, start: e.start, end: e.end }));
    const excluding = c.changeType === "new_exclusion" || c.changeType === "removed_requirement" || c.proposedValue.startsWith("Ruled out:");
    const open = c.proposedStatus !== "confirmed";
    const entry: BriefEntry = { requirementId, decisionId: c.decisionId, type: excluding ? "exclusion" : "requirement",
      requestRef: brief.requestRef, evidence: quotes, ...(c.answers.length ? { picked: c.answers } : {}),
      ...(open ? { reason: "The client’s answer is not definite." } : {}) };

    const reaffirm = c.changeType === "reaffirmed";
    // Editing a reply moves its quotations and gives a suggestion a new ID, so compare the wording too.
    const key = (e: BriefEntry) => JSON.stringify([e.decisionId, e.type, e.evidence.map(q => q.text.trim().toLowerCase())]);
    if (!reaffirm && all.some(e => e.evidence.every(q => q.source === "reply") && key(e) === key(entry))) {
      skip(ALREADY_PRESENT); continue;
    }
    // An indefinite answer is added beside the old entry; it replaces nothing.
    const change = (list: readonly BriefEntry[]) => reaffirm
      ? list.map(e => targets.has(e.requirementId) ? { ...e, confirmations: [...(e.confirmations ?? []), ...quotes] } : e)
      : open ? [...list] : list.filter(e => !targets.has(e.requirementId));
    const exclusions = change(brief.exclusions);
    if (!reaffirm && excluding && !open) exclusions.push(entry);

    const sections = brief.sections.map((s): BriefSection => {
      const confirmed = change(s.confirmed), unclear = change(s.unclear);
      if (!reaffirm && s.decisionId === c.decisionId) {
        if (open) unclear.push(entry); else if (!excluding) confirmed.push(entry);
      }
      const touched = s.decisionId === c.decisionId || [...s.confirmed, ...s.unclear].some(e => targets.has(e.requirementId));
      if (!touched) return s;
      // A section left open for an unverifiable quotation has no entry to show for it, so it stays open.
      const status = unclear.length || (s.status === "unclear" && !s.unclear.length) ? "unclear"
        : confirmed.length || exclusions.some(e => e.decisionId === s.decisionId) ? "confirmed" : "missing";
      return { ...s, confirmed, unclear, status };
    });
    brief = { ...brief, sections, exclusions, missing: sections.filter(s => s.status === "missing").map(s => s.decisionId),
      evidenceRefs: [...brief.evidenceRefs, ...quotes.map(q => q.id)], appliedChanges: [...(brief.appliedChanges ?? []), p.id] };
    applied.push(p);
  }
  return { brief, applied, skipped };
}

export const applicationsOf = (saved: readonly AppliedChange[] | undefined): readonly AppliedChange[] =>
  Array.isArray(saved) ? saved.filter(a => a?.id && a.change?.id) : [];

/** The generated brief with every recorded application replayed, so regeneration never loses one. */
export function buildBrief(analysis: AnalysisResult, saved?: readonly AppliedChange[]): ProjectBrief {
  const base = generateProjectBrief(analysis);
  return applyAcceptedChanges(base, applicationsOf(saved).filter(a => a.requestRef === base.requestRef)
    .map(a => ({ id: a.id, change: a.change, status: "accepted", blocker: null }))).brief;
}
