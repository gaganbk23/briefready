import type { QuoteView } from "@/lib/evidenceView";
import type { Selection } from "@/lib/highlight";

export interface SelectProps {
  selection: Selection | null;
  /** `origin` is the control used, so focus can return to it. */
  onSelect: (next: Selection, origin: HTMLElement) => void;
}

/** One verified quotation. Used by the decision cards and the conflicts. */
export default function QuoteButton({ quote, requirementId, name, selection, onSelect }: SelectProps & { quote: QuoteView; requirementId: string; name: string }) {
  const chosen = selection?.requirementId === requirementId;
  const active = chosen && (!selection.quoteId || selection.quoteId === quote.id);
  return (<button type="button" aria-pressed={chosen && selection.quoteId === quote.id}
    onClick={event => onSelect({ requirementId, quoteId: quote.id }, event.currentTarget)}
    className={`block w-full cursor-pointer border-l-4 px-3 py-2 text-left hover:bg-teal/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-royal ${active ? "border-navy bg-royal/10" : "border-teal bg-white"}`}>
    <span className="sr-only">{name}: </span>
    <span className="block break-words text-sm font-medium">“{quote.text}”</span>
    <span className="mt-1 block text-xs text-slate-600">Original request, characters {quote.start}–{quote.end}{active && <b className="ml-2 text-navy">Highlighted above</b>}</span>
  </button>);
}
