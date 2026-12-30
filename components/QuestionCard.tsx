import { useRef, useState } from "react";
import { Lock, PenLine, Pencil } from "lucide-react";
import { saveQuestionEdit } from "@/lib/answerOptions";
import { PRIORITY_NAMES } from "@/lib/clientQuestions";
import { DECISION_CATEGORIES } from "@/lib/constants";
import type { ClientQuestion, QuestionEdit } from "@/types/briefready";

const label = (id: string) => DECISION_CATEGORIES.find(c => c.id === id)!.label;
const HINTS: Partial<Record<string, string>> = { deadline: "Client writes a date", budget: "Client writes an amount", design: "Client shares links or describes the style" };

interface Props { original: ClientQuestion; shown: ClientQuestion; edits: readonly QuestionEdit[]; requestRef: string; onSave?: (edits: readonly QuestionEdit[]) => void; controls?: React.ReactNode }

export default function QuestionCard({ original, shown: q, edits, requestRef, onSave, controls }: Props) {
  const [draft, setDraft] = useState<{ text: string; options: string } | null>(null);
  const [error, setError] = useState("");
  const editButton = useRef<HTMLButtonElement>(null);
  const backToEdit = () => setTimeout(() => editButton.current?.focus(), 0);
  const edited = q !== original;
  const options = q.answerOptions ?? [];
  const type = q.allowsMultipleSelection ? "checkbox" : "radio";
  const save = () => {
    const result = saveQuestionEdit(edits, original, requestRef, draft!.text, draft!.options.split("\n"));
    if (result.error) return setError(result.error);
    onSave?.(result.edits); setDraft(null); setError(""); backToEdit();
  };
  return (<li className="card question">
    <div className="question-head">
      <span className="question-number" aria-hidden>{q.number}</span>
      <div className="question-title">
        <h3 className="type-card"><span className="sr-only">{q.number}. </span>{q.text}</h3>
        <p className="question-tags"><span className="tag">{q.covers.map(label).join(" and ")}</span>
          <span className="tag tag-priority">{q.priority <= 5 ? `Priority ${q.priority}` : "Other open point"}</span>
          <span className="tag">{q.answerMode === "text" ? <><PenLine size={12} aria-hidden />Written response</> : q.allowsMultipleSelection ? "Multiple choice" : "Single choice"}</span>
          {edited && <span className="tag tag-ours">Edited by us</span>}
          {!onSave && <span className="tag"><Lock size={12} aria-hidden />Finalized</span>}</p>
      </div>
    </div>
    {q.allowsMultipleSelection && <p className="type-support">Choose all that apply.</p>}
    {options.length > 0 && <div className="options">
      {options.map(o => <label key={o.optionLabel} className="option"><input type={type} disabled aria-hidden /><strong>{o.optionLabel}</strong><span>{o.optionValue}</span></label>)}
      {q.allowOther && <label className="option"><input type={type} disabled aria-hidden /><strong>Other</strong><span>Please explain.</span></label>}</div>}
    {q.answerMode === "text" && <p className="written">{HINTS[q.decisionId] ?? "Client writes an answer"}</p>}
    <p className="text-sm text-slate-600">Why we ask: {q.reason}</p>
    {edited && <p className="text-sm text-slate-500">Original question: {original.text}{original.answerOptions?.length ? ` Original choices: ${original.answerOptions.map(o => `${o.optionLabel}) ${o.optionValue}`).join(" ")}` : ""}</p>}
    {q.evidence.length > 0 && <details className="text-sm"><summary className="cursor-pointer text-royal">Client’s words</summary>
      {q.evidence.map(e => <p key={e.id} className="whitespace-pre-wrap">“{e.text}” <span className="text-xs text-slate-500">(characters {e.start}–{e.end})</span></p>)}</details>}
    {!onSave ? null : draft ? <div data-editing className="space-y-3">
      <label className="block text-sm font-semibold">Question wording<textarea autoFocus aria-describedby={error ? `edit-error-${q.id}` : undefined} className="field mt-1 font-normal" value={draft.text} onChange={e => setDraft({ ...draft, text: e.target.value })} /></label>
      <label className="block text-sm font-semibold">Choices, one per line (up to three; leave empty for a written answer)<textarea className="field mt-1 min-h-28 font-normal" value={draft.options} onChange={e => setDraft({ ...draft, options: e.target.value })} /></label>
      {error && <p id={`edit-error-${q.id}`} role="alert" className="error">{error}</p>}
      <div className="doc-actions"><button type="button" className="btn primary" onClick={save}>Save</button><button type="button" className="btn" onClick={() => { setDraft(null); setError(""); backToEdit(); }}>Cancel</button></div>
    </div> : <button ref={editButton} type="button" className="btn sm" aria-label={`Edit question ${q.number}`} onClick={() => setDraft({ text: q.text, options: options.map(o => o.optionValue).join("\n") })}><Pencil size={14} aria-hidden />Edit</button>}
    {controls}
  </li>);
}
