import { TriangleAlert } from "lucide-react";
import type { ConflictView } from "@/lib/evidenceView";
import ReviewSection from "./ReviewSection";
import QuoteButton, { type SelectProps } from "./QuoteButton";
import { Badge } from "./StatusBadge";

const INCOMPLETE = "Conflict evidence is incomplete and needs review.";
const letter = (index: number) => String.fromCharCode(65 + index);

export default function ConflictsSection({ conflicts, ...select }: SelectProps & { conflicts: readonly ConflictView[] }) {
  return (<ReviewSection id="conflicts" title="Conflicting requirements" count={conflicts.length} status={<Badge status="unclear" />}
    description="These parts of the request contain conflicting information that needs clarification before the brief can be finalized."
    empty="No conflicting requirements were detected.">
      <ul className="space-y-3">{conflicts.map((conflict, number) => (<li key={conflict.id} className="rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <TriangleAlert size={18} aria-hidden className="text-amber-700" />
          <h3 className="font-extrabold">{conflict.label} conflict</h3>
          <Badge status="unclear" />
        </div>
        <p className="mt-1 text-xs text-slate-600">Decision category: {conflict.label}</p>
        {!conflict.complete && <p role="note" className="mt-3 text-sm font-semibold text-amber-900">{INCOMPLETE}</p>}
        <div className="mt-3 grid gap-3 sm:grid-cols-2">{conflict.statements.map((statement, i) => (<div key={statement.requirementId} className="min-w-0 rounded-xl border border-line bg-white p-3">
          <h4 className="text-sm font-bold">Statement {letter(i)}{statement.kind === "exclusion" && " (exclusion)"}</h4>
          {statement.quotes.map((quote, q) => quote.context === undefined
            ? <p key={quote.id} className="mt-2 text-sm text-amber-900">This quotation could not be verified against the original request.</p>
            : <div key={quote.id} className="mt-2 space-y-1">
              <QuoteButton quote={quote} requirementId={statement.requirementId} {...select}
                name={`Highlight ${conflict.label} conflict ${number + 1}, statement ${letter(i)}, quotation ${q + 1}`} />
              {quote.context !== quote.text && <p className="break-words px-3 text-xs text-slate-600">Original wording: <q>{quote.context}</q></p>}
            </div>)}
        </div>))}</div>
        <h4 className="mt-4 text-sm font-bold">Why clarification is needed</h4>
        {conflict.explanations.length > 0 ? conflict.explanations.map(text => <p key={text} className="mt-1 text-sm">{text}</p>)
          : <p className="mt-1 text-sm">{INCOMPLETE}</p>}
      </li>))}</ul>
  </ReviewSection>);
}
