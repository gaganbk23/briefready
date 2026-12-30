import { applicationsOf, applyAcceptedChanges, buildBrief, type Candidate } from "./apply";
import { checklistChanges, checklistFor } from "./checklistSync";
import { generateProjectBrief } from "./projectBrief";
import { historyOf, recordChangeHistory } from "./history";
import { acceptBlocker, reviewEntries } from "./review";
import { currentAnalysis } from "./workflow";
import type { AppState } from "../types/briefready";

export const applicationId = (key: string, fingerprint: string) => JSON.stringify([key, fingerprint]);

export function applySummary(state: AppState) {
  const entries = reviewEntries(state), done = new Set(applicationsOf(state.applications).map(a => a.id));
  const analysis = currentAnalysis(state), requestRef = analysis && generateProjectBrief(analysis).requestRef;
  const applied = (e: (typeof entries)[number]) => !!e.review && done.has(applicationId(e.key, e.review.fingerprint));
  const accepted = entries.filter(e => e.status === "accepted" && !e.outdated);
  return { waiting: accepted.filter(e => !applied(e)), accepted: accepted.length, applied: applicationsOf(state.applications).filter(a => a.requestRef === requestRef).length,
    clarification: entries.filter(e => e.status === "needs_clarification").length,
    rejected: entries.filter(e => e.status === "rejected").length, isApplied: applied };
}

/** Applies what is eligible and records it, as one state change. */
export function applyApproved(state: AppState, now: () => Date = () => new Date()) {
  const analysis = currentAnalysis(state);
  const { waiting } = applySummary(state);
  if (!analysis || !waiting.length) return { applied: 0, skipped: [], patch: null };
  const candidates: Candidate[] = waiting.map(e => ({ id: applicationId(e.key, e.review!.fingerprint), change: e.change,
    status: e.status, blocker: acceptBlocker(state, e.key) }));
  const result = applyAcceptedChanges(buildBrief(analysis, state.applications), candidates);
  if (!result.applied.length) return { applied: 0, skipped: result.skipped, patch: null };
  const at = now().toISOString(), requestRef = result.brief.requestRef;
  const applications = [...applicationsOf(state.applications), ...result.applied.map(p => ({ id: p.id, requestRef, appliedAt: at, change: p.change }))];
  const history = result.applied.reduce((h, p) => recordChangeHistory(h, p.change,
    { action: "applied", previousStatus: "accepted", newStatus: "accepted", at, note: null, requestRef, eventRef: p.id }), historyOf(state));
  let checklist = null;
  try { checklist = checklistChanges(checklistFor(state), checklistFor({ ...state, applications, projectBrief: result.brief })); }
  catch { /* Reported as a failed checklist update; the brief changes stand. */ }
  return { applied: result.applied.length, skipped: result.skipped,
    patch: { applications, history, projectBrief: result.brief, step: 2, lastApply: { checklist, count: result.applied.length, skipped: result.skipped.map(s => `${s.value}: ${s.reason}`) } } };
}
