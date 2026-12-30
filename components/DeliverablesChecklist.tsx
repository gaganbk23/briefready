import { checklistProgress, setCompletion, staleCompletions } from "@/lib/checklist";
import { checklistFor } from "@/lib/checklistSync";
import { DECISION_CATEGORIES } from "@/lib/constants";
import type { Brief } from "@/lib/useBrief";
import type { DecisionId } from "@/types/briefready";

const label = (id: DecisionId) => DECISION_CATEGORIES.find(c => c.id === id)!.label;
function show(id: DecisionId) {
  const section = document.getElementById(`brief-${id}`);
  section?.scrollIntoView({ block: "start" });
  section?.focus({ preventScroll: true });
}

export default function DeliverablesChecklist({ state, update }: Pick<Brief, "state" | "update">) {
  if (!state.projectBrief) return null;
  const done = Array.isArray(state.checklist) ? state.checklist : [];
  const { items: synced, archived } = checklistFor(state);
  const items = [...synced];
  const stale = staleCompletions(done, [...items, ...archived]);
  const { total, completed, remaining, percent } = checklistProgress(items);
  const groups = [...new Set(items.map(i => i.decisionId))];
  return (<section aria-labelledby="checklist-title" className="card checklist">
    <h2 id="checklist-title" className="type-section">Deliverables checklist</h2>
    {total > 0 && <div>
      <p role="status" className="sr-only">{percent}% of tasks done. {total} active, {completed} completed, {remaining} pending.</p>
      <dl className="stats">{[["Active", total], ["Completed", completed], ["Pending", remaining], ["Done", `${percent}%`]].map(([name, value]) => <div key={name}><dt className="type-meta">{name}</dt><dd className="type-page">{value}</dd></div>)}</dl>
      <progress aria-label="Checklist progress" className="check-progress" max={total} value={completed} />
      <p className="text-xs text-slate-500">This tracks your work only. It does not change what the client agreed.</p>
    </div>}
    {!total && <div><p className="font-bold">No confirmed deliverables are available yet.</p>
      <p className="text-sm text-slate-500">Unresolved client decisions must be clarified before they can become confirmed checklist items.</p></div>}
    {groups.map(group => {
      const list = items.filter(i => i.decisionId === group);
      return (<div key={group} className="rounded-xl border border-line p-4">
        <h3 className="flex justify-between gap-2 font-bold">{label(group)}<span className="text-sm font-normal text-slate-500">{list.length} {list.length === 1 ? "item" : "items"}</span></h3>
        <ul className="divide-y divide-line">{list.map(item => (<li key={item.id} className={item.completed ? "check-item done" : "check-item"}>
          <label className="check-label">
            <input type="checkbox" className="mt-1 size-5 shrink-0 accent-teal" checked={item.completed}
              onChange={e => update({ checklist: setCompletion(done, item, e.target.checked) })} />
            <span className={`min-w-0 break-words ${item.completed ? "text-slate-500 line-through decoration-teal" : ""}`}>{item.requirement}</span>
            <span className="ml-auto shrink-0 text-xs font-semibold text-teal">{item.completed ? "Completed" : "To do"}</span>
          </label>
          {item.previous && !item.completed && <p className="ml-8 text-sm text-amber-800">Reset to pending because the client changed this work. Previously: {item.previous}</p>}
          {item.fromReply && <p className="ml-8 text-xs font-semibold text-royal">Source: client reply</p>}
          {item.needsReview && !item.fromReply && <p className="ml-8 text-sm font-semibold text-amber-800">Needs review: the requirement changed after you completed it. Check the work, then tick it again.</p>}
          <details className="ml-8 text-sm"><summary className="cursor-pointer text-royal">{item.fromReply ? "Client’s reply" : "Client’s quotation"}</summary>
            {item.evidence.map(q => (<p key={q.id} className="mt-1 whitespace-pre-wrap break-words">“{q.text}”
              <span className="block text-xs text-slate-500">{item.fromReply ? "Client reply" : item.requestRef}, characters {q.start}–{q.end} · {item.requirementId}</span></p>))}
          </details>
          <button type="button" className="ml-8 text-sm text-royal underline" onClick={() => show(item.decisionId)}>View {label(item.decisionId)} in the brief</button>
        </li>))}</ul>
      </div>);
    })}
    {archived.length > 0 && <details className="rounded-xl border border-dashed border-line p-4 text-sm">
      <summary className="cursor-pointer font-bold">Archived items ({archived.length})</summary>
      <ul className="mt-2 space-y-2">{archived.map(i => (<li key={`${i.archivedBy}-${i.id}`} className="break-words">{i.requirement}
        <span className="block text-xs text-slate-500">{i.reason === "removed" ? "Removed by the client" : "Replaced by a client change"} on {new Date(i.archivedAt).toLocaleDateString()}. Was {i.completed ? "completed" : "pending"}. Client’s reply: {i.archiveEvidence.map(e => `“${e.text}”`).join(" ")} Suggestion {i.archivedProposalId}.</span></li>))}</ul></details>}
    {stale.length > 0 && <div className="border-l-4 border-amber-500 bg-amber-50 p-4 text-sm">
      <p className="font-bold">Needs review: completed tasks no longer on the checklist</p>
      <ul>{stale.map(d => (<li key={d.requirementId} className="mt-2 break-words">“{d.quotation}” ({label(d.decisionId) ?? "Unknown"}){" "}
        <button type="button" className="text-royal underline" aria-label={`Dismiss: ${d.quotation}`} onClick={() => update({ checklist: done.filter(x => x !== d) })}>Dismiss</button></li>))}</ul>
    </div>}
  </section>);
}
