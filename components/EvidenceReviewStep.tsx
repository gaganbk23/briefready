import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronDown, Highlighter, TriangleAlert } from "lucide-react";
import { buildEvidenceView, MISSING_TEXT, type DecisionCardView, type RequirementView } from "@/lib/evidenceView";
import { FILTERS, filterCards, type DecisionFilter } from "@/lib/filters";
import { findSelected, isVerifiedQuote, rangesFor, toggleSelection, toneOf, type Selection } from "@/lib/highlight";
import type { Brief } from "@/lib/useBrief";
import ConflictsSection from "./ConflictsSection";
import type { DecisionStatus } from "@/types/briefready";
import HighlightedRequest from "./HighlightedRequest";
import QuoteButton, { type SelectProps as BaseSelectProps } from "./QuoteButton";
import RejectedSection from "./RejectedSection";
import { Badge, STATUS } from "./StatusBadge";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const ABOUT: Record<DecisionStatus, string> = { confirmed: "Clearly stated by the client.", unclear: "Needs further clarification.", missing: "Not specified in the request." };
const STATUSES = ["confirmed", "unclear", "missing"] as const;

function SummaryCard({ status, count, active, onClick }: { status: DecisionStatus; count: number; active: boolean; onClick: () => void }) {
  const { label, Icon } = STATUS[status];
  return (<button type="button" onClick={onClick} aria-pressed={active} aria-label={`${label}: ${plural(count, "decision")}. Show only these.`} className={`card summary-card summary-${status}`}>
    <span className="summary-label"><Icon size={18} aria-hidden />{label}</span>
    <span className="summary-count">{count}</span>
    <span className="type-meta">{ABOUT[status]}</span>
  </button>);
}

function Intro() {
  return (<div><p className="eyebrow">Step 02 · Requirement Analysis</p><h1 className="type-display">Evidence Review</h1>
    <p className="type-support mt-1">Understand what your client has confirmed, what needs clarification and what is still missing.</p></div>);
}

interface SelectProps extends BaseSelectProps { request: string }

const buttonId = (requirementId: string) => `select-${requirementId}`;

function Requirement({ item, name, request, selection, onSelect }: SelectProps & { item: RequirementView; name: string }) {
  const exclusion = item.kind === "exclusion";
  const chosen = selection?.requirementId === item.id;
  const verified = item.quotes.filter(q => isVerifiedQuote(request, q));
  const action = chosen && !selection.quoteId ? "Shown in request" : "Show in request";
  return (<li className={`rounded-xl border p-3 sm:p-4 ${chosen ? "border-navy bg-white ring-2 ring-navy" : "border-line bg-paper/60"}`}>
    <div className="flex flex-wrap items-center gap-2">
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${exclusion ? "bg-slate-200 text-slate-700" : "bg-teal/10 text-teal"}`}>{exclusion ? "Exclusion: the client does not want this" : "Requirement"}</span>
      <Badge status={item.status} />
      <button type="button" id={buttonId(item.id)} disabled={verified.length === 0} aria-pressed={chosen && !selection.quoteId}
        aria-label={`${action}: ${name}`} onClick={event => onSelect({ requirementId: item.id }, event.currentTarget)}
        className="btn ml-auto min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-royal">
        <Highlighter size={16} aria-hidden />{action}
      </button>
    </div>
    {item.quotes.length === 0 ? <p className="mt-3 text-sm text-slate-500">No supporting quotation is available.</p>
      : <ul className="mt-3 space-y-2">{item.quotes.map((q, index) => {
        if (!verified.includes(q)) {
          return (<li key={q.id} className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900">
            <TriangleAlert size={14} aria-hidden className="mr-1.5 inline" />This quotation could not be verified against the original request, so it is not highlighted.</li>);
        }
        return (<li key={q.id}><QuoteButton quote={q} requirementId={item.id} name={`Highlight quotation ${index + 1}`} selection={selection} onSelect={onSelect} /></li>);
      })}</ul>}
    {item.details.length > 0 && <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">{item.details.map(d => (<div key={d.label} className="contents"><dt className="font-semibold text-slate-600">{d.label}</dt><dd className="break-words">{d.value}</dd></div>))}</dl>}
    {item.note && <p className="mt-3 text-sm text-slate-600">{item.note}</p>}
    {item.warning && <p role="note" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900"><b>Needs clarification:</b> {item.warning}</p>}
    {item.conflicts.length > 0 && <div role="note" className="mt-3 rounded-lg border border-amber-400 bg-amber-50 p-2.5 text-sm text-amber-900"><b>Conflict:</b> this contradicts{item.conflicts.map(text => (<q key={text} className="ml-1 break-words">{text}</q>))}</div>}
  </li>);
}

function DecisionCard({ card, hidden, ...select }: SelectProps & { card: DecisionCardView; hidden: boolean }) {
  const { edge } = STATUS[card.status];
  // Hidden rather than removed, so an opened card stays open across filters.
  return (<li hidden={hidden}><details className={`group rounded-2xl border border-l-4 border-line bg-white shadow-sm ${edge}`}>
    <summary className="flex min-h-14 cursor-pointer list-none items-start gap-3 rounded-2xl p-4 transition hover:bg-paper/70 focus-visible:outline-2 focus-visible:outline-royal marker:content-none [&::-webkit-details-marker]:hidden sm:p-5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h3 className="type-card">{card.number}. {card.label}</h3><Badge status={card.status} /></div>
        <p className="mt-1 text-xs text-slate-500">{plural(card.requirementCount, "requirement")} · {plural(card.quoteCount, "supporting quotation")}</p>
        {card.explanation && <p className="mt-2 text-sm text-slate-700">{card.explanation}</p>}
      </div>
      <ChevronDown size={20} aria-hidden className="mt-1 shrink-0 text-slate-500 transition group-open:rotate-180" />
    </summary>
    <div className="enter space-y-4 border-t border-line p-3 sm:p-5">
      {card.requirements.length > 0 ? (["requirement", "exclusion"] as const).map(kind => {
        // Numbers follow the card's own order, so names stay the same when grouped.
        const group = card.requirements.map((item, index) => ({ item, number: index + 1 })).filter(entry => entry.item.kind === kind);
        return group.length > 0 && <div key={kind} className="space-y-2">
          <h4 className="text-sm font-bold">{kind === "requirement" ? "Requirements" : "Exclusions"} ({group.length})</h4>
          <ul className="space-y-3">{group.map(({ item, number }) => <Requirement key={item.id} item={item} name={`${card.label}, requirement ${number}`} {...select} />)}</ul>
        </div>;
      })
        : <p className="text-sm text-slate-600">{card.status === "missing" ? MISSING_TEXT : "No supporting requirements are recorded for this decision."}</p>}
    </div>
  </details></li>);
}

export default function EvidenceReviewStep({ state, go }: Brief) {
  const view = buildEvidenceView(state);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [filter, setFilter] = useState<DecisionFilter>("all");
  const decisionsSection = useRef<HTMLElement>(null);
  /** The control that made the current selection: a decision card or a conflict. */
  const origin = useRef<HTMLElement | null>(null);
  const onSelect = (next: Selection, from: HTMLElement) => {
    origin.current = from;
    setSelection(current => toggleSelection(current, next));
  };
  useEffect(() => {
    const clearOnEscape = (event: KeyboardEvent) => {
      // Escape inside the "Clear saved data" dialog only closes the dialog.
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) setSelection(null);
    };
    window.addEventListener("keydown", clearOnEscape);
    return () => window.removeEventListener("keydown", clearOnEscape);
  }, []);
  if (view.kind === "unavailable") {
    return (<section className="enter evidence"><Intro />
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 shadow-sm" role="alert"><h2 className="font-bold">Results are not available</h2><p className="mt-1 text-sm">{view.message}</p>
        <button className="btn primary mt-4 min-h-11" onClick={() => go(0)}>Back to Request</button></div>
    </section>);
  }
  const { summary } = view;
  const selected = findSelected(view.cards, selection);
  const ranges = selected ? rangesFor(view.request, selected.item, selection!) : [];
  const onReturn = () => {
    const button = origin.current;
    // A filter may be hiding the card, and a section or card may be collapsed.
    if (button?.closest("li[hidden]")) flushSync(() => setFilter("all"));
    // Open without the expand animation: scrolling and focus need the content in place now.
    const opened: HTMLDetailsElement[] = [];
    for (let d = button?.closest("details"); d; d = d.parentElement?.closest("details")) {
      d.dataset.instant = "";
      d.open = true;
      opened.push(d);
    }
    void button?.offsetHeight; // apply the styles before animations are allowed again
    opened.forEach(d => delete d.dataset.instant);
    button?.scrollIntoView({ block: "center" });
    button?.focus({ preventScroll: true });
  };
  const onClear = () => {
    // The clear button disappears, so hand focus back to where the choice was made.
    const target = origin.current?.getClientRects().length ? origin.current : document.getElementById("original-request-text");
    target?.focus({ preventScroll: true });
    setSelection(null);
  };
  const shown = new Set(filterCards(view.cards, filter).map(card => card.id));
  const showOnly = (next: DecisionStatus) => {
    setFilter(next);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    decisionsSection.current?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
  };
  return (<section className="enter evidence"><Intro />
    <section aria-labelledby="coverage" className="space-y-3">
      <h2 id="coverage" className="sr-only">Decision coverage</h2>
      <div className="summary-grid">{STATUSES.map(k => <SummaryCard key={k} status={k} count={summary[k]} active={filter === k} onClick={() => showOnly(k)} />)}</div>
      <p className="type-label">{summary.total} decisions reviewed</p>
      <div className="distribution" role="img" aria-label={STATUSES.map(k => `${STATUS[k].label} ${summary[k]}`).join(", ")}>
        {STATUSES.map(k => summary[k] > 0 && <span key={k} className={`distribution-${k}`} style={{ flexGrow: summary[k] }} />)}</div>
      <p className="type-meta">Completeness measures how many of the 12 project decisions are covered. It does not measure project quality.</p>
    </section>
    <HighlightedRequest request={view.request} ranges={ranges} selection={selected ? selection : null}
      tone={selected ? toneOf(selected.item) : "confirmed"} selectedName={selected ? `${selected.card.label}, requirement ${selected.number}` : undefined}
      onClear={onClear} onReturn={onReturn} />
    <section ref={decisionsSection} aria-labelledby="decisions" className="scroll-mt-4 space-y-3">
      <h2 id="decisions" className="type-section">The 12 decisions</h2>
      <div role="group" aria-label="Filter decisions by status" className="flex flex-wrap gap-2">
        {FILTERS.map(f => <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}
          className="btn pill">
          {f.label} ({f.id === "all" ? summary.total : summary[f.id]})
        </button>)}
      </div>
      <p role="status" className="text-sm text-slate-600">Showing {shown.size} of {plural(summary.total, "decision")}</p>
      {shown.size === 0 && <p className="rounded-xl border border-dashed border-line bg-white p-4 text-sm text-slate-600">No decisions are marked {FILTERS.find(f => f.id === filter)!.label}.</p>}
      <ol className="space-y-3">{view.cards.map(card => <DecisionCard key={card.id} card={card} hidden={!shown.has(card.id)} request={view.request} selection={selection} onSelect={onSelect} />)}</ol>
    </section>
    <ConflictsSection conflicts={view.conflicts} selection={selection} onSelect={onSelect} />
    <RejectedSection rejected={view.rejected} />
  </section>);
}
