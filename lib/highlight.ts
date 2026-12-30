import { isExactQuote } from "./analysisResult";
import type { EvidenceQuote } from "@/types/briefready";
import type { DecisionCardView, QuoteView, RequirementView } from "./evidenceView";

/** What the user picked. Without a `quoteId`, every quotation of the requirement is active. */
export interface Selection { readonly requirementId: string; readonly quoteId?: string }

export type Tone = "confirmed" | "unclear" | "exclusion";

export interface HighlightRange { readonly start: number; readonly end: number; readonly active: boolean }

/** A slice of the request. Segments never overlap and, joined, equal the request. */
export interface Segment {
  readonly start: number;
  readonly end: number;
  readonly text: string;
  readonly highlighted: boolean;
  readonly active: boolean;
}

/** True when the position falls between the two halves of an emoji or other surrogate pair. */
const splitsCharacter = (text: string, at: number) =>
  /[\uD800-\uDBFF]/.test(text.charAt(at - 1)) && /[\uDC00-\uDFFF]/.test(text.charAt(at));

/** Exact match at the stored positions only: no searching and no approximate matching. */
export function isVerifiedQuote(request: string, quote: Pick<QuoteView, "text" | "start" | "end">): boolean {
  return typeof quote?.text === "string" && isExactQuote(quote as EvidenceQuote, request) && quote.start < quote.end
    && !splitsCharacter(request, quote.start) && !splitsCharacter(request, quote.end);
}

/** Choosing the current selection again clears it. */
export function toggleSelection(current: Selection | null, next: Selection): Selection | null {
  return current?.requirementId === next.requirementId && current.quoteId === next.quoteId ? null : next;
}

export function toneOf(item: Pick<RequirementView, "kind" | "status">): Tone {
  if (item.kind === "exclusion") return "exclusion";
  return item.status === "confirmed" ? "confirmed" : "unclear";
}

export function findSelected(cards: readonly DecisionCardView[], selection: Selection | null) {
  if (!selection) return null;
  for (const card of cards) {
    const index = card.requirements.findIndex(item => item.id === selection.requirementId);
    if (index >= 0) return { card, item: card.requirements[index]!, number: index + 1 };
  }
  return null;
}

/** The verified quotations of one requirement, marked active according to the selection. */
export function rangesFor(request: string, item: RequirementView, selection: Selection): HighlightRange[] {
  return item.quotes.filter(q => isVerifiedQuote(request, q))
    .map(q => ({ start: q.start, end: q.end, active: !selection.quoteId || selection.quoteId === q.id }));
}

/**
 * Cuts the request at every range boundary, so overlapping ranges become flat
 * neighbouring segments: nothing is nested, duplicated or dropped.
 * Ranges must already be verified.
 */
export function buildSegments(request: string, ranges: readonly HighlightRange[]): Segment[] {
  const cuts = [...new Set([0, request.length, ...ranges.flatMap(r => [r.start, r.end])])].sort((a, b) => a - b);
  return cuts.slice(1).map((end, i): Segment => {
    const start = cuts[i]!;
    const covering = ranges.filter(r => r.start <= start && r.end >= end);
    return { start, end, text: request.slice(start, end), highlighted: covering.length > 0, active: covering.some(r => r.active) };
  });
}
