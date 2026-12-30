import { useEffect, useState } from "react";
import { Check, CircleHelp, Clock, TriangleAlert, X } from "lucide-react";
import { DECISION_CATEGORIES } from "@/lib/constants";
import { acceptBlocker, currentSets, reviewEntries, type ReviewEntry } from "@/lib/review";
import type { Brief } from "@/lib/useBrief";
import type { ChangeType, ReviewStatus } from "@/types/briefready";
import { applyReopen, applyReview, historyOf, recordOutdated } from "@/lib/history";
import { applyApproved, applySummary } from "@/lib/applyAction";
import ChangeHistory from "./ChangeHistory";
import { Badge } from "./StatusBadge";
import { Empty } from "./ui";

const TYPES: Record<ChangeType, string> = {
  new_requirement: "New requirement", updated_requirement: "Updated requirement", new_exclusion: "New exclusion",
  removed_requirement: "Removed requirement", changed_responsibility: "Changed responsibility", changed_deadline: "Changed deadline",
  changed_budget: "Changed budget", client_answer: "Client-selected answer", reaffirmed: "Reaffirmed requirement",
  conflict_clarification: "Conflict requiring clarification",
};
const REVIEW: Record<ReviewStatus, string> = { pending: "Pending", accepted: "Accepted", rejected: "Rejected", needs_clarification: "Needs clarification" };
const label = (id: string) => DECISION_CATEGORIES.find(c => c.id === id)?.label ?? id;

/** The whole line of the reply a quotation sits on, so a short phrase keeps its meaning. */
const line = (text: string, start: number, end: number) => {
  const from = text.lastIndexOf("\n", start - 1) + 1, to = text.indexOf("\n", end);
  return text.slice(from, to < 0 ? text.length : to).trim();
};

const BADGE: Record<ReviewStatus, [string, typeof Check]> = { pending: ["badge-unclear", Clock], accepted: ["badge-confirmed", Check],
  rejected: ["badge-rejected", X], needs_clarification: ["badge-unclear", CircleHelp] };
const SUMMARY: [Exclude<ReviewStatus, never>, string][] = [["pending", "Waiting for review."], ["accepted", "Approved by you."], ["rejected", "Declined by you."], ["needs_clarification", "Require more information."]];

type Decision = Exclude<ReviewStatus, "pending">;
interface CardProps { entry: ReviewEntry; reply: string; blocker: string | null; decide: (s: Decision) => void; reopen: () => void; applied: boolean }

function Card({ entry, reply, blocker, decide, reopen, applied }: CardProps) {
  const { change: c, review, status, outdated, current } = entry;
  const [badge, Icon] = BADGE[status];
  return (<li id={`change-${c.replyId}-${c.id}`} tabIndex={-1} className="card change">
    <div className="doc-heading">
      <h3 id={`title-${c.replyId}-${c.id}`} className="type-card">{TYPES[c.changeType]}: {label(c.decisionId)}</h3>
      <span className={`badge ${badge}`}><Icon size={12} aria-hidden />{REVIEW[status]}{outdated ? " (outdated)" : ""}</span></div>
    <p className="type-meta">Reference {c.id} · Created {new Date(c.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</p>
    {outdated && <p className="text-sm font-semibold text-amber-800">{current
      ? `This suggestion changed after you marked it ${REVIEW[review!.status]}. Select Change decision to review it again.`
      : "The request or reply behind this has changed. It is kept for reference and will not be applied."}</p>}
    {c.conflict && <div className="finding conflict">
      <h4 className="conflict-title"><TriangleAlert size={16} aria-hidden />Conflict: {label(c.decisionId)}</h4>
      <p>{c.conflict}</p>
      <p><strong>Original statement:</strong> {c.originalEvidence.length ? c.originalEvidence.map(q => `“${q.text}”`).join(" ") : "No quotation from the original request is linked."}</p>
      <p><strong>New client statement:</strong> {c.replyEvidence.map(q => `“${q.text}”`).join(" ")}</p>
      <p className="type-label">This conflict needs clarification and is not approved.</p></div>}
    <dl className="compare">
      <div className="compare-side"><dt className="type-label">Previous value</dt><dd className="whitespace-pre-wrap">{c.previousValue}</dd><dd><Badge status={c.previousStatus} /></dd></div>
      <div className="compare-side compare-new"><dt className="type-label">Proposed new value</dt><dd className="whitespace-pre-wrap">{c.proposedValue}</dd><dd className="text-xs text-slate-500">Status if approved:</dd><dd><Badge status={c.proposedStatus} /></dd></div>
    </dl>
    <div className="evidence-list"><h4 className="type-label">Supporting evidence</h4>
      {c.originalEvidence.map(q => <div key={q.id} className="quote-block"><p className="type-meta evidence-source">Original client request</p><p>“{q.text}”</p><p className="type-meta">characters {q.start}–{q.end}</p></div>)}
      {c.answers.map((a, i) => <div key={i} className="finding">
        <p className="type-label">{a.optionLabel ? `Client picked ${a.questionNumber}${a.optionLabel}` : `Client wrote an answer to question ${a.questionNumber}`}</p>
        <p>Question sent: {a.questionNumber}. {a.questionText}</p>
        {a.optionText !== null ? <p>Selected option: {a.optionLabel}) {a.optionText}</p> : <p className="whitespace-pre-wrap">Client’s words: “{a.response}”</p>}
        <p className="type-meta">Frozen question list {a.snapshotId}</p></div>)}
      {c.replyEvidence.map(e => <div key={e.id} className="quote-block"><p className="type-meta evidence-source">Client reply</p><p>“{current ? line(reply, e.start, e.end) : e.text}”</p><p className="type-meta">quoted: “{e.text}”, characters {e.start}–{e.end}</p></div>)}
    </div>
    <p className="type-support">{c.explanation}</p>
    {review && <p className="text-sm">Marked {REVIEW[review.status]} on {new Date(review.reviewedAt).toLocaleString()}.{review.note && ` Note: ${review.note}`}</p>}
    {current && !review && <div className="space-y-2">
      <div className="doc-actions">
        <button type="button" className="btn primary" aria-describedby={`title-${c.replyId}-${c.id}${blocker ? ` blocked-${c.replyId}-${c.id}` : ""}`} disabled={!!blocker} onClick={() => decide("accepted")}><Check size={16} aria-hidden />Accept</button>
        <button type="button" className="btn reject" aria-describedby={`title-${c.replyId}-${c.id}`} onClick={() => decide("rejected")}><X size={16} aria-hidden />Reject</button>
        <button type="button" className="btn clarify" aria-describedby={`title-${c.replyId}-${c.id}`} onClick={() => decide("needs_clarification")}><CircleHelp size={16} aria-hidden />Needs clarification</button></div>
      {blocker && <p id={`blocked-${c.replyId}-${c.id}`} className="text-sm text-amber-800">Accept is unavailable. {blocker}</p>}</div>}
    {applied && <p className="text-sm font-semibold">Applied to your Project Brief. This decision can no longer be changed here.</p>}
    {current && review && !applied && <button type="button" className="btn" aria-describedby={`title-${c.replyId}-${c.id}`} onClick={reopen}>Change decision</button>}
  </li>);
}

const FILTERS = ["all", "pending", "accepted", "rejected", "needs_clarification"] as const;

export default function ReviewChangesStep({ state, saved, update }: Brief) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [notice, setNotice] = useState("");
  const [applyNotice, setApplyNotice] = useState("");
  const entries = reviewEntries(state);
  const shown = entries.filter(e => filter === "all" || e.status === filter);
  const count = (f: (typeof FILTERS)[number]) => entries.filter(e => f === "all" || e.status === f).length;
  const warnings = currentSets(state).flatMap(({ set }) => set.warnings);
  useEffect(() => {
    const history = recordOutdated(state);
    if (history.length > historyOf(state).length) update({ history });
  }, [state]);

  const summary = applySummary(state);
  const apply = () => {
    if (!window.confirm("Only accepted changes will be applied to your Project Brief. Pending, rejected and unresolved changes will remain untouched. Applied changes cannot be undone here.")) return;
    const result = applyApproved(state);
    if (result.patch) return update(result.patch);
    setApplyNotice(`Nothing was applied. ${result.skipped.map(s => `${s.value}: ${s.reason}`).join(" ")}`);
  };

  const decide = (key: string, status: Decision) => {
    let note = "";
    if (status === "accepted") {
      if (!window.confirm("Accept this proposed change? It will be marked as approved, but your Project Brief will not be updated until you apply the approved changes.")) return;
    } else {
      // Cancel returns null; an empty answer confirms without a note.
      const answer = window.prompt(status === "rejected" ? "Reject this proposed change? You can add a reason (optional)."
        : "Mark this as Needs clarification? You can note what to ask (optional).", "");
      if (answer === null) return;
      note = answer;
    }
    const result = applyReview(state, key, status, note);
    if ("error" in result) return setNotice(result.error);
    update(result);
    keepFocus(key);
    setNotice(`Marked ${REVIEW[status]}. Your project brief is unchanged.`);
  };
  /** The used button disappears, so keep focus on its card, or the filter if the card left the list. */
  const keepFocus = (key: string) => {
    const e = entries.find(x => x.key === key);
    setTimeout(() => (document.getElementById(`change-${e?.change.replyId}-${e?.change.id}`)
      ?? document.querySelector<HTMLElement>('.filter-row [aria-pressed="true"]'))?.focus(), 0);
  };
  const reopen = (key: string) => {
    if (!window.confirm("Change this decision? It returns to Pending. The earlier decision and note stay in Change History.")) return;
    const result = applyReopen(state, key);
    if ("error" in result) return setNotice(result.error!);
    update(result);
    setNotice("Returned to Pending.");
    keepFocus(key);
  };

  const conflicts = entries.filter(e => e.change.conflict);
  const jump = (e: ReviewEntry) => { setFilter("all"); setTimeout(() => { const el = document.getElementById(`change-${e.change.replyId}-${e.change.id}`); el?.scrollIntoView({ block: "start" }); el?.focus({ preventScroll: true }); }, 0); };

  return (<section className="enter brief-screen">
    <header className="brief-intro">
      <p className="eyebrow">Step 06</p>
      <h1 className="type-display">Review proposed changes</h1>
      <p className="type-support">Your client’s reply may change the original project agreement. Review each proposed change before updating your project brief.</p>
      <p className="brief-facts"><span>{entries.length} proposed {entries.length === 1 ? "change" : "changes"}</span><span>{count("pending")} pending</span><span>{count("accepted")} accepted</span><span>{count("rejected")} rejected</span></p>
    </header>
    {!saved && <p role="alert" className="notice">Could not save to this browser. Your decisions will be lost on refresh.</p>}
    <dl className="stats">{SUMMARY.map(([k, about]) => { const [, Icon] = BADGE[k]; return <div key={k} className={`stat-${k}`}><dt className="type-label"><Icon size={14} aria-hidden />{REVIEW[k]}</dt><dd className="type-page">{count(k)}</dd><dd className="type-meta">{about}</dd></div>; })}</dl>
    {!entries.length ? <Empty title="No proposed changes to show" text="Go back to Client reply and select Review Reply." /> : <>
      <div role="group" aria-label="Filter by review status" className="filter-row">
        {FILTERS.map(f => <button key={f} type="button" aria-pressed={filter === f} className="btn pill sm" onClick={() => setFilter(f)}>{f === "all" ? "All" : REVIEW[f]} ({count(f)})</button>)}</div>
      <p role="status" className="type-label">{notice}</p>
      {!shown.length && <Empty title="Nothing under this filter" text="Choose All to see every suggestion." />}
      <h2 className="sr-only">Proposed changes</h2>
      <ul className="question-list">{shown.map(e => <Card key={e.key} entry={e} reply={state.clientReplies?.find(r => r.id === e.change.replyId)?.text ?? ""}
        blocker={e.current && !e.review ? acceptBlocker(state, e.key) : null} decide={s => decide(e.key, s)} reopen={() => reopen(e.key)} applied={summary.isApplied(e)} />)}</ul></>}
    {conflicts.length > 0 && <div className="finding conflict"><h2 className="conflict-title"><TriangleAlert size={16} aria-hidden />{conflicts.length} {conflicts.length === 1 ? "change has a conflict" : "changes have conflicts"}</h2>
      <p>Conflicting changes cannot be accepted until the disagreement is resolved.</p>
      <div className="filter-row">{conflicts.map(e => <button key={e.key} type="button" className="btn sm" onClick={() => jump(e)}>{label(e.change.decisionId)}: {e.change.id}</button>)}</div></div>}
    {warnings.length > 0 && <details className="card"><summary className="summary-link">Not turned into suggestions ({warnings.length})</summary>
      <ul className="question-list">{warnings.map(w => <li key={w.id} className="finding"><p className="whitespace-pre-wrap">“{w.text}”</p><p className="type-meta">{w.reason}</p></li>)}</ul></details>}
    <ChangeHistory history={historyOf(state)} />
    {!!entries.length && <section className="card reference apply" aria-labelledby="apply-title">
      <h2 id="apply-title" className="type-section">Apply Approved Changes</h2>
      <p className="type-support">Only approved changes will be applied to your Project Brief. Pending, rejected and unresolved changes will remain untouched.</p>
      <p className="brief-facts"><span>Ready to apply: {summary.waiting.length}</span><span>Already applied: {summary.applied}</span><span>Skipped last time: {state.lastApply?.skipped.length ?? 0}</span><span>Needs clarification: {summary.clarification}</span><span>Rejected: {summary.rejected}</span></p>
      <div className="doc-actions"><button type="button" className="btn primary lg" disabled={!summary.waiting.length} onClick={apply}><Check size={16} aria-hidden />Apply Approved Changes</button></div>
      <p role="status" className="error">{applyNotice}</p>
    </section>}
  </section>);
}
