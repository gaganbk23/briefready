import { useState } from "react";
import { Check, CircleHelp, Clock, RotateCcw, X } from "lucide-react";
import { DECISION_CATEGORIES } from "@/lib/constants";
import { filterHistory, summarize, type HistoryFilter } from "@/lib/history";
import type { ChangeHistoryEntry, HistoryAction, ReviewStatus } from "@/types/briefready";

const STATUS: Record<ReviewStatus, string> = { pending: "Pending", accepted: "Accepted", rejected: "Rejected", needs_clarification: "Needs clarification" };
const ACTIONS: Record<HistoryAction, { label: string; icon: typeof Check; style: string }> = {
  accepted: { label: "Proposal accepted", icon: Check, style: "tl-ok" },
  rejected: { label: "Proposal rejected", icon: X, style: "tl-rejected" },
  needs_clarification: { label: "Marked for clarification", icon: CircleHelp, style: "tl-warn" },
  changed: { label: "Review decision changed", icon: RotateCcw, style: "tl-royal" },
  applied: { label: "Applied to Project Brief", icon: Check, style: "tl-royal" },
  outdated: { label: "Decision found outdated", icon: Clock, style: "tl-muted" },
};
const FILTERS: [HistoryFilter, string][] = [["all", "All Activity"], ["accepted", "Accepted"], ["rejected", "Rejected"],
  ["needs_clarification", "Needs Clarification"], ["other", "Other Review Activity"]];

function Item({ e }: { e: ChangeHistoryEntry }) {
  const { label, icon: Icon, style } = ACTIONS[e.action];
  return (<li className={`timeline-item ${style}`}><details>
    <summary className="cursor-pointer space-y-1">
      <span className="timeline-title"><Icon size={16} aria-hidden />{label}: {DECISION_CATEGORIES.find(c => c.id === e.decisionId)?.label ?? e.decisionId}</span>
      <span className="block type-meta">{new Date(e.at).toLocaleString()}. {STATUS[e.previousStatus]} to {STATUS[e.newStatus]}.</span>
      <span className="block"><strong>Previous:</strong> {e.previousValue}</span><span className="block"><strong>Proposed:</strong> {e.proposedValue}</span></summary>
    <div className="evidence-list whitespace-pre-wrap">
      {e.conflict && <p><strong>Conflict at the time:</strong> {e.conflict}</p>}
      {e.originalEvidence.map(q => <p key={q.id}>Original request: “{q.text}” (characters {q.start}–{q.end})</p>)}
      {e.replyEvidence.map(q => <p key={q.id}>Client’s reply: “{q.text}” (characters {q.start}–{q.end})</p>)}
      {e.questions.map((a, i) => <p key={i}>Question {a.questionNumber}: {a.questionText} Answer: {a.optionText !== null ? `${a.optionLabel}) ${a.optionText}` : a.response}</p>)}
      {e.note && <p><strong>Your note:</strong> {e.note}</p>}
      {e.limitations.map(l => <p key={l} className="text-slate-500">{l}</p>)}
      <p className="text-xs text-slate-500">Suggestion {e.proposalId}</p>
    </div></details></li>);
}

export default function ChangeHistory({ history }: { history: readonly ChangeHistoryEntry[] }) {
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [newest, setNewest] = useState(true);
  const s = summarize(history), shown = filterHistory(history, filter, newest);
  return (<section aria-labelledby="history" className="history">
    <div><h2 id="history" className="type-section">Change History</h2>
      <p className="text-sm text-slate-600">Track every review decision made while updating this project brief.</p></div>
    {!history.length ? <p className="text-sm text-slate-500">No activity recorded yet. Accept, reject or mark a suggestion to start the history.</p> : <>
      <p className="text-sm">{s.actions} review actions on {s.proposals} suggestions. Now: {s.accepted} accepted, {s.rejected} rejected, {s.clarification} waiting for clarification.</p>
      <div role="group" aria-label="Filter history" className="filter-row">
        {FILTERS.map(([f, name]) => <button key={f} type="button" aria-pressed={filter === f} className="btn pill sm" onClick={() => setFilter(f)}>{name} ({filterHistory(history, f).length})</button>)}
        <button type="button" className="btn sm" onClick={() => setNewest(!newest)}>{newest ? "Show oldest first" : "Show newest first"}</button></div>
      {!shown.length && <p className="text-sm text-slate-500">No events under this filter.</p>}
      <ol className="timeline">{shown.map(e => <Item key={e.id} e={e} />)}</ol></>}
  </section>);
}
