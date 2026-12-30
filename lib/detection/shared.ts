import { prepareAnalysisInput, toOriginalSpan, type PreparedAnalysisInput } from "../analysisInput";
import type { DecisionId, EvidenceQuote, NonEmptyArray, RequirementItem, RequirementType } from "@/types/briefready";

/** One sentence, or one side of a "but". Positions refer to the prepared (matching) text. */
export interface Clause {
  readonly text: string;
  readonly start: number;
  readonly isQuestion: boolean;
  /** The nearest earlier line ending in ":", for bulleted lists. */
  readonly heading?: string;
}

/** A possible requirement. A candidate with a `doubt` is never marked Confirmed. */
export interface Candidate {
  readonly start: number;
  readonly end: number;
  readonly type: RequirementType;
  readonly key: string;
  readonly doubt?: string;
  /** Extra fact stated by the client; does not affect the status. */
  readonly note?: string;
  /** A separate list item whose quote may overlap another, as in "no blog or payments". */
  readonly distinct?: boolean;
}

const HEDGE = /\b(?:maybe|perhaps|possibly|probably|might|may (?:also )?(?:want|need|be|add)|we may|could (?:also )?be|we could|not (?:yet |entirely |really |too )?(?:sure|certain|decided)|unsure|undecided|whether|thinking (?:about|of)|considering|if (?:possible|needed|budget|the budget|we can)|eventually|later|in (?:the )?future|or something|i guess|i think|(?:don't|do not) think|if (?:we|i|you|it|there|the)|optional|nice to have)\b/i;

/** "not only" and "not sure" are not refusals. */
export const NEGATION = /\b(?:don't|do not|does not|doesn't|won't|will not|shouldn't|should not|must not|isn't|is not|not|no|never|without)\b(?!\s+(?:only|just|sure|certain|decided))/i;

export function splitClauses(text: string): Clause[] {
  // Sentence ends, new lines, semicolons and "but". "e.g." and "i.e." do not end a sentence.
  const boundary = /(?<!\b(?:e\.g|i\.e|vs|mr|mrs|ms|dr))[.!?]+(?=\s|$)|\n|;|,?\s+(?:but(?!\s+also)|however|although|though)\b,?/gi;
  const clauses: Clause[] = [];
  let start = 0;
  let heading: string | undefined;
  const add = (end: number, terminator: string) => {
    const part = text.slice(start, end);
    if (part.trim() === "") return;
    const isBullet = /^\s*(?:[-*•]|\d+[.)])\s/.test(part);
    if (!isBullet) heading = undefined;
    // "Can you build...?" is a polite request, not an open question.
    const isQuestion = terminator.includes("?") && !/\b(?:(?:can|could|would|will) you|can we (?:get|have))\b/i.test(part);
    clauses.push({ text: part, start, isQuestion, heading });
    if (/:\s*$/.test(part)) heading = part;
  };
  for (const match of text.matchAll(boundary)) {
    add(match.index, match[0]);
    start = match.index + match[0].length;
  }
  add(text.length, "");
  return clauses;
}

export function doubtAbout(clause: Clause, wording: string): string | undefined {
  if (clause.isQuestion) return "Asked as a question, not stated.";
  return HEDGE.test(wording) ? "The wording is tentative." : undefined;
}

/** Drops spaces and sentence punctuation from the end of a range. */
export function trimEnd(text: string, start: number, end: number): number {
  while (end > start && /[\s,.:;!?\-–—]/.test(text.charAt(end - 1))) end--;
  return end;
}

/**
 * Turns candidates into requirement items. Overlapping matches become one, and
 * a phrase repeated elsewhere becomes extra evidence on the same item.
 */
function toRequirements(input: PreparedAnalysisInput, decisionId: DecisionId, candidates: readonly Candidate[]): RequirementItem[] {
  const kept: Candidate[] = [];
  for (const candidate of [...candidates].sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (candidate.end > candidate.start && !kept.some(k => candidate.start < k.end && k.start < candidate.end
      && !(candidate.distinct && k.distinct && candidate.key !== k.key))) kept.push(candidate);
  }

  const groups = new Map<string, [Candidate, ...Candidate[]]>();
  for (const candidate of kept) {
    const key = [candidate.type, candidate.doubt ?? "", candidate.note ?? "", candidate.key].join("|");
    const group = groups.get(key);
    if (group) group.push(candidate);
    else groups.set(key, [candidate]);
  }

  return [...groups.values()].map(([first, ...rest]): RequirementItem => {
    const span = toOriginalSpan(input, first.start, first.end);
    const id = `${decisionId}-${span.start}-${span.end}`;
    const quote = (c: Candidate, i: number): EvidenceQuote =>
      ({ id: `${id}-q${i + 1}`, requirementId: id, source: "request", ...toOriginalSpan(input, c.start, c.end) });
    const evidence: NonEmptyArray<EvidenceQuote> = [quote(first, 0), ...rest.map((c, i) => quote(c, i + 1))];
    const base = { id, decisionId, type: first.type, evidence };
    return first.doubt ? { ...base, status: "unclear", explanation: first.doubt } : { ...base, status: "confirmed", explanation: first.note };
  });
}

/** Shared wrapper for the three detectors. */
export function detect(request: string, decisionId: DecisionId, find: (clauses: Clause[]) => Candidate[]): RequirementItem[] {
  const input = prepareAnalysisInput(request);
  return toRequirements(input, decisionId, find(splitClauses(input.text)));
}
