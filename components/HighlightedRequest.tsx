import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { buildSegments, type HighlightRange, type Selection, type Tone } from "@/lib/highlight";

/** Each tone differs by underline style as well as colour. */
export const TONES: Record<Tone, { label: string; line: string; mark: string }> = {
  confirmed: { label: "Confirmed", line: "solid underline", mark: "bg-green-100 decoration-green-700 decoration-solid" },
  unclear: { label: "Unclear", line: "dashed underline", mark: "bg-amber-100 decoration-amber-700 decoration-dashed" },
  exclusion: { label: "Exclusion", line: "dotted underline", mark: "bg-slate-200 text-slate-700 decoration-slate-600 decoration-dotted" },
};
const MARK = "rounded-sm box-decoration-clone text-navy underline decoration-2 underline-offset-4";

interface Props {
  request: string;
  ranges: readonly HighlightRange[];
  tone: Tone;
  /** A new object for every choice the user makes, so each one scrolls into view. */
  selection: Selection | null;
  /** Names the selected requirement, e.g. "Deadline, requirement 1". */
  selectedName?: string;
  onClear: () => void;
  onReturn: () => void;
}

export default function HighlightedRequest({ request, ranges, tone, selection, selectedName, onClear, onReturn }: Props) {
  const section = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = box.current;
    const mark = container?.querySelector("[data-active]");
    if (!selection || !container || !mark) return;
    const behavior: ScrollBehavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    const outer = container.getBoundingClientRect();
    const inner = mark.getBoundingClientRect();
    const onScreen = outer.top >= 0 && outer.bottom <= window.innerHeight;
    if (inner.top < outer.top || inner.bottom > outer.bottom) {
      // Jump inside the box when it is off screen, so only one smooth scroll runs at a time.
      container.scrollBy({ top: inner.top - outer.top - container.clientHeight / 3, behavior: onScreen ? behavior : "auto" });
    }
    if (!onScreen) section.current?.scrollIntoView({ block: "start", behavior });
  }, [selection]);

  return (<section ref={section} aria-labelledby="original" className="card scroll-mt-4">
    <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="original" className="type-section">Original Client Request</h2><span className="text-xs font-semibold text-slate-500">Original text — unchanged</span></div>
    <p className="mt-2 text-sm text-slate-600">{selectedName ? "Highlighted text shows the exact words supporting this requirement." : "Select a requirement below to see the exact words that support it."}</p>
    <ul aria-label="Highlighting legend" className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-xs">
      {Object.values(TONES).map(t => <li key={t.label}><span className={`${MARK} ${t.mark}`}>{t.label}</span><span className="sr-only">: {t.line}</span></li>)}
      <li><span className="rounded-sm px-1 font-semibold outline-2 outline-navy">Outline: selected quotation</span></li>
    </ul>
    <p role="status" className={selectedName ? "mt-2 text-sm font-semibold" : "sr-only"}>
      {selectedName && (ranges.length
        ? <>{selectedName}. <span className={`${MARK} ${TONES[tone].mark}`}>{TONES[tone].label}: {TONES[tone].line}</span></>
        : `${selectedName}. No quotation could be verified, so nothing is highlighted.`)}
    </p>
    {selectedName && <div className="mt-2 flex flex-wrap gap-2">
      <button type="button" className="btn min-h-11" onClick={onReturn}>Back to requirement</button>
      <button type="button" className="btn min-h-11" onClick={onClear}><X size={16} aria-hidden />Clear highlight</button>
    </div>}
    <div ref={box} id="original-request-text" data-source="request" tabIndex={0} role="region" aria-label="Original client request text"
      className="mt-3 max-h-80 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-paper/60 p-4 text-sm leading-loose focus:outline-2 focus:outline-royal">
      {buildSegments(request, ranges).map(s => s.highlighted
        ? <mark key={s.start} data-active={s.active || undefined} className={`${MARK} ${TONES[tone].mark} ${s.active ? "font-semibold outline-2 outline-navy" : ""}`}>{s.text}</mark>
        : <span key={s.start}>{s.text}</span>)}
    </div>
  </section>);
}
