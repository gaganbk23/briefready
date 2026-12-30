import type { RequirementItem } from "@/types/briefready";
import { doubtNear, refusalOf, type Mention, type Refusal } from "./mentions";
import type { Clause } from "./shared";

/** Context rules shared by the Design, Devices and Deadline detectors. */

const OTHERS = /\b(?:competitors?(?:'s?)?|(?:another|a different)\s+(?:company|business|website|site|app|client|project|agency)|other\s+(?:companies|businesses|websites|sites|apps|clients|projects?)|(?:previous|last|earlier)\s+(?:project|website|site|app|client|agency)|(?:my )?friend's)/i;
const OWN = /\b(?:(?:i|we)\b[^,]{0,25}\b(?:need|want|prefer|would like)|(?:i|we)'d (?:like|prefer)|please|use|make (?:it|ours)|ours)\b/i;
/** "Make it look like our competitor's site" is the client's own request. */
const COMPARISON = /\b(?:like|similar to|same\b[^,]{0,30}\bas|inspired by|match(?:es|ing)?)\s+(?:(?:a|an|the|this|that|my|our)\s+)?$/i;

/** True when the wording before `from` is about somebody else's work. */
export function aboutOthers(text: string, from: number): boolean {
  const lead = text.slice(0, from);
  const other = OTHERS.exec(lead);
  if (!other) return false;
  return !COMPARISON.test(lead.slice(0, other.index)) && !OWN.test(lead.slice(other.index + other[0].length));
}

/** A new instruction ends the reach of an earlier "no": "no dark theme, use blue". */
const NEW_INSTRUCTION = /(?:,\s*(?:(?:and|so)\s+)?|\s+and\s+)(?=(?:please\s+)?(?:use|prefer|make|choose|keep|go|support|launch|deliver|we|i|it)\b)/gi;
const ALSO_REFUSED = /\b(?:avoid|hate|dislike|instead of|rather than|anything but|nothing|isn't|wasn't|no need to (?:support|test (?:on|for|in)|cater (?:for|to)|worry about))\s+(?:(?:a|an|any|the)\s+)?$/i;

export function refused(text: string, mention: Mention): Refusal | undefined {
  const lead = text.slice(0, mention.from);
  const restart = [...lead.matchAll(NEW_INSTRUCTION)].pop();
  const offset = restart ? restart.index + restart[0].length : 0;
  const other = ALSO_REFUSED.exec(lead);
  if (other) return { from: other.index, to: mention.to };
  const found = refusalOf(text.slice(offset), { key: mention.key, from: mention.from - offset, to: mention.to - offset });
  if (!found) return;
  const from = found.from + offset;
  // "Not too dark" limits a preference; it does not rule it out.
  const soft = /\b(?:too|overly|very|necessarily)\b/i.test(text.slice(from, mention.from));
  return { from, to: found.to + offset, doubt: soft ? "Limits the preference without ruling it out." : found.doubt };
}

const TENTATIVE = /\b(?:if|unless|assuming|depending|ideally|hopefully|preferably|try to|tentative(?:ly)?|would be (?:nice|good|great)|we'?ll see)\b/i;

export function uncertain(clause: Clause, mentions: readonly Mention[], index: number): string | undefined {
  // "No later than" is a firm limit, not "maybe later".
  const text = clause.text.replace(/\b(?:no|not) later than\b/gi, m => " ".repeat(m.length));
  return doubtNear({ ...clause, text }, mentions, index) ?? (TENTATIVE.test(text) ? "The wording is conditional or tentative." : undefined);
}

/** Marks every item that `clashes` with another as unclear and links the two. Nothing is dropped. */
export function markConflicts(
  items: RequirementItem[], clashes: (a: RequirementItem, b: RequirementItem) => boolean, explanation: string,
): RequirementItem[] {
  return items.map(item => {
    const others = items.filter(other => other !== item && clashes(item, other)).map(other => other.id);
    if (others.length === 0) return item;
    const own = item.status === "unclear" && item.explanation ? `${item.explanation} ` : "";
    return { ...item, status: "unclear", conflictsWith: others, explanation: own + explanation };
  });
}

/** splitClauses ends a sentence at "Rs." or "Jan.", so rejoin what was cut before a number. */
export function rejoinAbbreviations(clauses: readonly Clause[], abbreviation: RegExp): Clause[] {
  const joined: Clause[] = [];
  for (const clause of clauses) {
    const last = joined[joined.length - 1];
    if (last && abbreviation.test(last.text) && /^\s*\d/.test(clause.text)) {
      const gap = ".".padEnd(clause.start - last.start - last.text.length, " ");
      joined[joined.length - 1] = { ...last, text: last.text + gap + clause.text, isQuestion: clause.isQuestion };
    } else joined.push(clause);
  }
  return joined;
}
