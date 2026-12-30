import { useState } from "react";
import { Pencil, Quote, Trash2 } from "lucide-react";
import { DECISION_CATEGORIES } from "@/lib/constants";
import { categoryNotes, editFor, needsReview, putNote, removeNote, saveSection, sectionFields, type Field } from "@/lib/briefEdits";
import type { Brief } from "@/lib/useBrief";
import { MISSING_TEXT } from "@/lib/projectBrief";
import type { BriefEntry, BriefNote, DecisionId, DecisionStatus, ProjectBrief } from "@/types/briefready";
import ExportButtons from "./ExportButtons";
import DeliverablesChecklist from "./DeliverablesChecklist";
import { Screen } from "./ui";

const NAME: Record<DecisionStatus, string> = { confirmed: "Confirmed", unclear: "To be confirmed", missing: "Not specified" };
const STATUS_BADGE: Record<DecisionStatus, string> = { confirmed: "badge-confirmed", unclear: "badge-unclear", missing: "badge-missing" };
function Ours({ note, brief, text }: { note: BriefNote; brief: ProjectBrief; text?: boolean }) {
  return (<div className="ours">
    <p className="text-xs font-bold text-royal">Added by us{needsReview(note, brief) && <span className="text-amber-800">. Needs review: the source has changed</span>}</p>
    {text !== false && <p className="whitespace-pre-wrap break-words">{note.text}</p>}
  </div>);
}

function Entries({ items, notes = [], brief }: { items: readonly BriefEntry[]; notes?: readonly BriefNote[]; brief: ProjectBrief }) {
  return (<ul className="entries">{items.map(entry => (<li key={entry.requirementId}>
    {[...entry.evidence, ...(entry.confirmations ?? [])].map((q, i) => { const a = entry.picked?.[i]; return (<figure key={q.id} className="evidence-quote">
      <Quote size={14} aria-hidden />
      <div><p className="type-meta evidence-source">{a ? "Client-picked answer" : q.source === "reply" ? "Client reply" : "Original client request"}</p>
        <blockquote>“{q.text}”</blockquote>
        <figcaption className="type-meta">{a ? `Client ${a.optionLabel ? `picked ${a.questionNumber}${a.optionLabel}` : `answered question ${a.questionNumber}`}. Question sent: ${a.questionText} (list ${a.snapshotId})`
          : `${q.source === "reply" ? "Reply" : entry.requestRef}, characters ${q.start}–${q.end} · ${entry.requirementId}`}</figcaption></div></figure>); })}
    {editFor(notes, entry) && <Ours note={editFor(notes, entry)!} brief={brief} />}
    {entry.reason && <p className="type-support">Why it is open: {entry.reason}</p>}
  </li>))}</ul>);
}

export default function ProjectBriefStep({ state, update, saved }: Brief) {
  const brief = state.projectBrief;
  const notes = state.addedByUs ?? [];
  const [editing, setEditing] = useState<DecisionId | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [draft, setDraft] = useState<{ id?: string; text: string; category: DecisionId | "" }>({ text: "", category: "" });
  const [message, setMessage] = useState("");
  const dirty = fields.some(f => f.value !== f.initial);
  const close = () => {
    const title = brief?.sections.find(s => s.decisionId === editing)?.title;
    setEditing(null); setFields([]);
    setTimeout(() => document.querySelector<HTMLElement>(`[aria-label="Edit ${title}"]`)?.focus(), 0);
  };
  const discard = () => !dirty || window.confirm("Discard your unsaved changes?");
  if (!brief) return (<Screen title="Project brief" text="The brief could not be generated."><p role="alert" className="card">Go back to Evidence Review and select Continue to Project Brief again.</p></Screen>);
  const save = () => {
    const result = saveSection(notes, fields);
    if (result.error) return setMessage(result.error);
    update({ addedByUs: result.notes }); setMessage("Changes saved."); close();
  };
  const saveNote = () => {
    if (!draft.text.trim()) return setMessage("Write something before saving the note.");
    const old = notes.find(n => n.id === draft.id);
    update({ addedByUs: putNote(notes, { kind: old?.kind ?? "note", text: draft.text, requestRef: brief.requestRef,
      decisionId: draft.category || undefined, requirementId: old?.requirementId, originalValue: old?.originalValue }, draft.id) });
    setDraft({ text: "", category: "" }); setMessage("Note saved.");
  };
  const label = (id?: DecisionId) => DECISION_CATEGORIES.find(c => c.id === id)?.label ?? "General";
  // Newest time actually saved with this project; regenerating the brief on a visit is not an edit.
  const lastUpdated = [state.analysis?.createdAt, ...(state.checklist ?? []).map(c => c.completedAt), ...notes.map(n => n.updatedAt), ...(state.applications ?? []).map(a => a.appliedAt)]
    .filter((t): t is string => !!t).sort().pop();
  const open = brief.sections.filter(s => s.unclear.length > 0 || s.status === "unclear");
  const jump = (id: DecisionId) => { const el = document.getElementById(`brief-${id}`); el?.scrollIntoView({ block: "start" }); el?.focus({ preventScroll: true }); };
  return (<section className="enter brief-screen">
    <header className="brief-intro">
      <p className="eyebrow">Step 03</p>
      <h1 className="type-display">Project Brief</h1>
      <p className="type-support">Your client’s requirements, organized into a clear and editable project document.</p>
      <p className="brief-facts"><span className="badge badge-unclear">Draft</span>
        {lastUpdated && <span>Last updated {new Date(lastUpdated).toLocaleDateString("en-GB", { dateStyle: "long" })}</span>}
        <span>{brief.sections.length} project decisions reviewed</span></p>
    </header>
    {!!brief.appliedChanges?.length && <div role="status" className="card border-l-4 border-l-teal text-sm">
      {state.lastApply && <p className="font-bold">Approved changes successfully applied to your Project Brief. {state.lastApply.count} applied, {state.lastApply.skipped.length} skipped.</p>}
      {state.lastApply?.skipped.map((s, i) => <p key={i}>Skipped {s}</p>)}
      {state.lastApply && (() => { const c = state.lastApply.checklist;
        if (c === null) return <p className="font-bold text-amber-800">The brief was updated, but the checklist could not be.</p>;
        if (!c) return null;
        return <>{c.added + c.updated + c.archived > 0 ? <p>Your deliverables checklist has been updated using approved client changes. New: {c.added}. Updated: {c.updated}. Archived: {c.archived}.</p> : <p>No checklist items changed.</p>}
          {c.failures.map(f => <p key={f} className="text-amber-800">Not added to the checklist: {f}</p>)}</>; })()}
      <p>Updated from client feedback. {(["confirmed", "unclear", "missing"] as const).map(k => `${NAME[k]}: ${brief.sections.filter(s => s.status === k).length}`).join(", ")}.</p></div>}
    <ExportButtons state={state} unsaved={dirty || !!draft.text.trim()} />
    <article className="document">
      <header className="document-head">
        <p className="eyebrow">BriefReady</p>
        <h2 className="type-page">Project Brief</h2>
        <p className="mt-2 text-sm"><strong>Draft</strong>. Generated {new Date(brief.generatedAt).toLocaleDateString("en-GB", { dateStyle: "long" })} from request {brief.requestRef}.</p>
      </header>
      {brief.warnings.length > 0 && <div role="alert"><ul className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">{brief.warnings.map(w => <li key={w}>{w}</li>)}</ul></div>}
      <p role="status" className="save-status">{saved ? (editing ? "" : message) : "Could not save to this browser. Your changes will be lost on refresh."}</p>
      {brief.sections.map((s, i) => { const quotes = [...s.confirmed, ...s.unclear].reduce((n, e) => n + e.evidence.length + (e.confirmations?.length ?? 0), 0); return (<section key={s.decisionId} id={`brief-${s.decisionId}`} tabIndex={-1} className="doc-section">
        <div className="doc-heading">
          <h3 className="type-section">{i + 1}. {s.title}</h3>
          <span className={`badge ${STATUS_BADGE[s.status]}`}>{NAME[s.status]}</span>
          {editing !== s.decisionId && <button type="button" className="btn sm" aria-label={`Edit ${s.title}`} onClick={() => { if (discard()) { setEditing(s.decisionId); setFields(sectionFields(s, notes, brief.requestRef)); setMessage(""); } }}><Pencil size={14} aria-hidden />Edit</button>}
        </div>
        {quotes > 0 && <p className="type-meta">{quotes} supporting {quotes === 1 ? "quotation" : "quotations"}</p>}
        {s.confirmed.length > 0 && <Entries items={s.confirmed} notes={notes} brief={brief} />}
        {s.unclear.length > 0 && <div className="unconfirmed"><p className="type-label">To be confirmed</p><Entries items={s.unclear} brief={brief} /></div>}
        {s.status === "missing" && <p className="type-support">{MISSING_TEXT}</p>}
        {s.status === "confirmed" && !s.confirmed.length && <p className="type-support">See Not wanted / Excluded.</p>}
        {categoryNotes(notes, s.decisionId).map(n => <Ours key={n.id} note={n} brief={brief} />)}
        {editing === s.decisionId && <div className="editor">
          {fields.map((f, n) => (<label key={f.key} className="type-label block">{f.label}
            {f.input.originalValue && <span className="type-meta block">Client’s words: “{f.input.originalValue}”</span>}
            <textarea className="field doc-textarea" autoFocus={n === 0} aria-describedby={message ? "edit-error" : undefined} value={f.value} onChange={e => setFields(fields.map((x, m) => m === n ? { ...x, value: e.target.value } : x))} /></label>))}
          {message && <p id="edit-error" role="alert" className="error">{message}</p>}
          <div className="doc-actions"><button type="button" className="btn primary" onClick={save}>Save</button><button type="button" className="btn" onClick={() => { if (discard()) { close(); setMessage(""); } }}>Cancel</button></div>
        </div>}
      </section>); })}
      {open.length > 0 && <section className="doc-section"><h3 className="type-section">To be confirmed</h3>
        <p className="type-support">These decisions still need your client’s answer.</p>
        <ul className="open-list">{open.map(s => <li key={s.decisionId}><button type="button" className="btn sm" onClick={() => jump(s.decisionId)}>{s.title}</button></li>)}</ul></section>}
      <section className="doc-section excluded"><h3 className="type-section">Not wanted / Excluded</h3>
        {brief.exclusions.length ? <Entries items={brief.exclusions} brief={brief} /> : <p className="type-support">No confirmed exclusions.</p>}</section>
    </article>
    <section className="card added" aria-labelledby="added-title">
        <div><h2 id="added-title" className="type-section">Added by us</h2><p className="type-support">Internal notes and details entered by the freelancer or studio.</p></div>
        {!notes.length && <p className="empty-note">No notes yet. Add one below. Notes are never treated as client agreement.</p>}
        {notes.map(n => (<div key={n.id} className="note">
          <Ours note={n} brief={brief} />
          <p className="type-meta">{label(n.decisionId)}. Created {new Date(n.createdAt).toLocaleString()}, updated {new Date(n.updatedAt).toLocaleString()}.{n.originalValue && ` Written beside the client wording: “${n.originalValue}”`}</p>
          <div className="doc-actions"><button type="button" className="btn sm" onClick={() => setDraft({ id: n.id, text: n.text, category: n.decisionId ?? "" })}><Pencil size={14} aria-hidden />Edit note</button>
            <button type="button" className="btn sm" onClick={() => { if (window.confirm("Delete this note?")) { update({ addedByUs: removeNote(notes, n.id) }); if (draft.id === n.id) setDraft({ text: "", category: "" }); setMessage("Note removed."); } }}><Trash2 size={14} aria-hidden />Delete note</button></div>
        </div>))}
        <label className="block text-sm font-semibold">Category
          <select className="field mt-1" value={draft.category} disabled={notes.find(n => n.id === draft.id)?.kind === "edit"} onChange={e => setDraft({ ...draft, category: e.target.value as DecisionId | "" })}>
            <option value="">General</option>{DECISION_CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <label className="block text-sm font-semibold">{draft.id ? "Edit note" : "New note"}<textarea className="field doc-textarea" value={draft.text} aria-invalid={message.startsWith("Write something") || undefined} aria-describedby={message ? "note-message" : undefined} onChange={e => setDraft({ ...draft, text: e.target.value })} /></label>
        {!editing && message && <p id="note-message" className="type-label">{message}</p>}
        <div className="doc-actions"><button type="button" className="btn primary" onClick={saveNote}>{draft.id ? "Save note" : "Add note"}</button>
          {draft.id && <button className="btn" onClick={() => setDraft({ text: "", category: "" })}>Cancel</button>}</div>
    </section>
    <DeliverablesChecklist state={state} update={update} />
  </section>);
}
