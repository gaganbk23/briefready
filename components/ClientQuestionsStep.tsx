import { Fragment, useMemo, useState } from "react";
import { Info, Lock } from "lucide-react";
import { generateAnswerOptions } from "@/lib/answerOptions";
import { generateClientQuestions, INITIAL_QUESTIONS, PRIORITY_NAMES } from "@/lib/clientQuestions";
import { DECISION_CATEGORIES } from "@/lib/constants";
import { generateProjectBrief } from "@/lib/projectBrief";
import { buildDraft, emptyDraft, finalize, locked, move, sourceIdOf } from "@/lib/questionSnapshot";
import type { Brief } from "@/lib/useBrief";
import { currentAnalysis } from "@/lib/workflow";
import type { ClientQuestion, DecisionId, FrozenQuestionList, QuestionDraft } from "@/types/briefready";
import CopyQuestions from "./CopyQuestions";
import QuestionCard from "./QuestionCard";
import { Empty } from "./ui";

const date = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });
// A heading appears wherever the priority changes, so the list is never reordered.
const heading = (all: readonly ClientQuestion[], i: number) => all[i]!.priority !== all[i - 1]?.priority &&
  <h2 className="priority-heading">{all[i]!.priority <= 5 ? `Priority ${all[i]!.priority}: ${PRIORITY_NAMES[all[i]!.priority - 1]}` : "Remaining open decisions"}</h2>;
const Frozen = ({ list }: { list: FrozenQuestionList }) => (<ol className="question-list">{list.questions.map((q, i) =>
  <Fragment key={q.id}>{heading(list.questions, i) && <li>{heading(list.questions, i)}</li>}<QuestionCard original={q} shown={q} edits={[]} requestRef={list.requestRef} /></Fragment>)}</ol>);

export default function ClientQuestionsStep({ state, update, saved }: Brief) {
  const [showAll, setShowAll] = useState(false);
  const [message, setMessage] = useState("");
  const [added, setAdded] = useState<{ text: string; options: string; decisionId: DecisionId }>({ text: "", options: "", decisionId: "goal" });
  const analysis = currentAnalysis(state);
  const source = useMemo(() => {
    if (!analysis) return null;
    const requestRef = generateProjectBrief(analysis).requestRef;
    const generated = generateClientQuestions(analysis).map(q => ({ ...q, ...generateAnswerOptions(q, analysis) }));
    return { requestRef, generated, sourceId: sourceIdOf(requestRef, generated) };
  }, [analysis]);
  const stored = state.frozenLists;
  const lists = useMemo(() => locked(Array.isArray(stored) ? stored : []), [stored]);
  const latest = lists.at(-1);
  const drafting = !latest || !!state.drafting;
  const edits = Array.isArray(state.questionEdits) ? state.questionEdits : [];
  const items = source ? buildDraft(source.generated, edits, state.questionDraft, source.requestRef) : [];
  const draft = source && state.questionDraft?.requestRef === source.requestRef ? state.questionDraft : emptyDraft(source?.requestRef ?? "");
  const change = (part: Partial<QuestionDraft>) => update({ questionDraft: { ...draft, ...part } });
  const ids = items.map(i => i.original.id);

  const finish = () => {
    if (!source) return;
    if (hasOpenEdit()) return setMessage("Save or clear your open edit before finalizing.");
    if (!window.confirm(`Finalize all ${items.length} questions? Their numbers, wording and answer choices will be locked.`)) return;
    try {
      update(finalize(lists, drafting, items.map(i => i.shown), source));
      setMessage("Question list finalized.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "The list could not be finalized."); }
  };
  const add = () => {
    const options = added.options.split("\n").map(o => o.trim()).filter(Boolean);
    if (!added.text.trim() || options.length > 3) return setMessage("Write a question, with no more than three choices.");
    const id = `Q-custom-${Date.now().toString(36)}`;
    change({ added: [...draft.added, { id, decisionId: added.decisionId, text: added.text.trim(), options }], order: [...ids, id] });
    setAdded({ ...added, text: "", options: "" }); setShowAll(true); setMessage("Question added at the end.");
  };

  const hasOpenEdit = () => !!document.querySelector("[data-editing]") || !!added.text.trim();

  const current: readonly ClientQuestion[] = drafting ? items.map(i => i.shown) : latest!.questions;
  const high = current.filter(q => q.priority <= 5).length;
  const levels = new Set(current.map(q => q.priority)).size;
  const state_ = drafting ? "Draft" : "Finalized";
  const stats: [string, string | number][] = [["Total questions", current.length], ["High priority (1–5)", high], ["Other open questions", current.length - high], ["List status", state_]];

  return (<section className="enter brief-screen">
    <header className="brief-intro">
      <p className="eyebrow">Step 04</p>
      <h1 className="type-display">Questions for your client</h1>
      <p className="type-support">Get the missing details confirmed before starting the project.</p>
      <p className="brief-facts"><span className={`badge ${drafting ? "badge-unclear" : "badge-confirmed"}`}>{state_}</span>
        <span>{current.length} {current.length === 1 ? "question" : "questions"}</span><span>{levels} priority {levels === 1 ? "level" : "levels"}</span></p>
    </header>
    <dl className="stats">{stats.map(([name, value]) => <div key={name}><dt className="type-meta">{name}</dt><dd className="type-page">{value}</dd></div>)}</dl>
    {!saved && <p role="alert" className="error">Could not save to this browser. Your questions, including finalized lists, will be lost on refresh.</p>}
    {!drafting && latest && <Frozen list={latest} />}
    {!source && <p role="alert" className="card">Review the request again to generate questions.</p>}
    {drafting && source && <div className="question-block">
      <p className="text-sm text-slate-600">Suggested choices are not agreements, and nothing here is recorded as an answer.</p>
      {latest && <button type="button" className="btn" onClick={() => { update({ drafting: false }); setMessage(""); }}>Back to finalized list</button>}
      {!items.length && <Empty title="Your request has no outstanding clarification questions." text="You can still add a question of your own." />}
      <ol className="question-list">{(showAll ? items : items.slice(0, INITIAL_QUESTIONS)).map(({ original, shown }, i) =>
        <Fragment key={original.id}>{heading(current, i) && <li>{heading(current, i)}</li>}<QuestionCard original={original} shown={shown} edits={edits} requestRef={source.requestRef} onSave={questionEdits => update({ questionEdits })}
          controls={<div className="flex flex-wrap gap-2">
            <button type="button" className="btn sm" disabled={i === 0} aria-label={`Move question ${i + 1} up`} onClick={() => change({ order: move(ids, original.id, -1) })}>Move up</button>
            <button type="button" className="btn sm" disabled={i === items.length - 1} aria-label={`Move question ${i + 1} down`} onClick={() => change({ order: move(ids, original.id, 1) })}>Move down</button>
            <button type="button" className="btn sm" aria-label={`Remove question ${i + 1}`} onClick={() => { change({ removed: [...draft.removed, original.id] }); setMessage("Question removed."); setTimeout(() => { const all = document.querySelectorAll<HTMLElement>('[aria-label^="Remove question"]'); all[Math.min(i, all.length - 1)]?.focus(); }, 0); }}>Remove</button>
          </div>} /></Fragment>)}</ol>
      {items.length > INITIAL_QUESTIONS && <button type="button" className="btn" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `Show ${items.length - INITIAL_QUESTIONS} more open points`}</button>}
      {draft.removed.length > 0 && <button type="button" className="btn" onClick={() => change({ removed: [] })}>Restore {draft.removed.length} removed</button>}
      <details className="card"><summary className="cursor-pointer font-semibold">Add a question</summary><div className="mt-3 space-y-3">
        <label className="block text-sm font-semibold">Decision<select className="field mt-1" value={added.decisionId} onChange={e => setAdded({ ...added, decisionId: e.target.value as DecisionId })}>
          {DECISION_CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <label className="block text-sm font-semibold">Question<textarea className="field mt-1" value={added.text} onChange={e => setAdded({ ...added, text: e.target.value })} /></label>
        <label className="block text-sm font-semibold">Choices, one per line (optional, up to three)<textarea className="field mt-1" value={added.options} onChange={e => setAdded({ ...added, options: e.target.value })} /></label>
        <button type="button" className="btn" onClick={add}>Add question</button></div></details>
    </div>}
    <p role="status" className="type-label">{message}</p>
    {drafting && source && <div className="card final-card">
      <Info size={18} aria-hidden />
      <p>Review your questions before sharing them. Once finalized and copied, question numbers and answer choices will remain unchanged.</p>
      <button type="button" className="btn" disabled={!items.length} onClick={finish}><Lock size={16} aria-hidden />Finalize Question List</button>
    </div>}
    {!drafting && latest && <div className="card final-card">
      <Lock size={18} aria-hidden />
      <div><h2 className="type-card">Finalized question list</h2>
        <p className="type-support">Version {latest.version}, {latest.questions.length} frozen {latest.questions.length === 1 ? "question" : "questions"}, finalized {date(latest.createdAt)}. It is read-only.</p>
        {source && latest.sourceId !== source.sourceId && <p role="alert" className="error">This list may be outdated: the request or its analysis has changed. Keep it for replies to what you already shared.</p>}</div>
      {source && <button type="button" className="btn" onClick={() => { update({ drafting: true }); setMessage(""); }}>Start New Question List</button>}
    </div>}
    {(drafting ? !!source && items.length > 0 : true) && <CopyQuestions lists={lists} drafting={drafting} questions={items.map(i => i.shown)}
      source={source} copiedAt={state.copiedAt ?? {}} update={p => { setMessage(""); update(p); }} hasOpenEdit={hasOpenEdit} />}
    {lists.slice(0, drafting ? undefined : -1).reverse().map(list => <details key={list.id} className="card"><summary className="cursor-pointer font-semibold">Version {list.version}, finalized {date(list.createdAt)} ({list.questions.length} {list.questions.length === 1 ? "question" : "questions"})</summary>
      <div className="mt-3"><Frozen list={list} /></div></details>)}
    <aside className="reply-tip"><h2 className="type-label">How your client can reply</h2>
      <p className="type-meta">Your client can reply using simple numbered answers such as 1B, 2A, 3C. Suggested options are only possible answers: the client makes the actual selection, and you review any changes before applying them.</p></aside>
  </section>);
}
