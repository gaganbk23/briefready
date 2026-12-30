import type { RequirementItem } from "@/types/briefready";
import { aboutOthers, markConflicts, refused, rejoinAbbreviations, uncertain } from "./context";
import { findMentions, headingDoubt, term, type Term } from "./mentions";
import { detect, type Candidate, type Clause } from "./shared";

/** Dates are quoted as written. Nothing here calculates or converts a calendar date. */
const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December|(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\.?)";
const DAY = "(?:[12]\\d|3[01]|0?[1-9])(?:st|nd|rd|th)?";
const YEAR = "(?:,? 20\\d\\d)?";
const PREP = "(?:(?:(?:no|not) later than|by|before|on|until|till|due(?: on| by)?) (?:the )?)?";
const END = "(?:(?:the )?(?:end|start|beginning|middle) of )";
const WEEKDAY = "(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)";
const NUMBER = "(?:\\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fourteen|fifteen|twenty|thirty|sixty|ninety)";
const UNIT = "(?:(?:working|business|calendar) )?(?:hours?|days?|weeks?|months?)";

type Kind = "date" | "numeric" | "limit" | "relative" | "range" | "period" | "event" | "vague" | "none";

const TERMS: readonly Term[] = [
  term("none", "no (?:(?:fixed|hard|strict|specific) )?deadline"),
  term("date", `${PREP}(?:${WEEKDAY},? )?(?:${DAY}(?: of)? ${MONTH}${YEAR}|${MONTH} ${DAY}${YEAR}|20\\d\\d-\\d\\d-\\d\\d)`),
  term("numeric", `${PREP}\\d{1,2}[/.]\\d{1,2}[/.](?:20)?\\d\\d`),
  term("range", `(?:(?:within|in|about|around|roughly) )?(?:(?:a )?(?:few|couple(?: of)?|several) ${UNIT}|${NUMBER}\\s*(?:-|to|or)\\s*${NUMBER} ${UNIT})`),
  term("limit", `(?:(?:within|in|under|take(?:s)?(?: no more than)?|no (?:later|more) than) )?${NUMBER}[- ]${UNIT}(?: from (?:now|today|the start))?(?![- ](?:support|service|trial|returns?|warranty|delivery|access))`),
  term("relative", `${PREP}(?:(?:next|this|coming) ${WEEKDAY}|(?<=\\b(?:by|before|on) )${WEEKDAY}|tomorrow|today|${END}(?:the |this |next )?(?:week|month|quarter|year))|(?:by|before) ${WEEKDAY}`),
  term("relative", `(?:by|before) (?:${END})?${MONTH}(?: 20\\d\\d)?`),
  term("period", `(?:(?:some ?time|sometime) )?(?:(?:in|during) )?(?:next (?:week|month|quarter|year))|(?:(?:some ?time|sometime) )?(?:in|during|around) (?:${MONTH})(?: 20\\d\\d)?`),
  term("vague", "ASAP|as (?:soon|early|quickly) as (?:possible|you can)|at the earliest|quickly|soon|shortly|urgent(?:ly)?|no (?:rush|hurry)|flexible (?:deadline|timeline)|(?:deadline|timeline) is flexible"),
  term("event", "(?:before|by|in time for|ahead of) (?:the|our|my) (?:(?!(?:end|start|beginning|middle)\\b)[\\p{L}-]+ ){0,3}?(?:exhibition|expo|launch|event|conference|fair|festival|season|sale|opening|anniversary|wedding|holidays?|show|meeting)(?: season)?|(?:before|by|in time for) (?:Christmas|Diwali|Dussehra|Dasara|Eid|Easter|New Year|Black Friday)"),
];

/** A date is only a deadline when the wording is about delivering the work. */
const DELIVERY = /\b(?:launch\w*|complet\w+|finish\w*|deliver\w*|ready|go(?:es|ing)? live|due|deadline|timeline|timeframe|publish\w*|releas\w+|submit\w*|hand ?over|project|done|make (?:it|that)|(?:need|want)(?:s|ed)? (?:it|this|everything)|(?:need|want|require)s?\b[^,]{0,40}?\b(?:website|site|app|application|store|page|logo|brochure)|(?:website|site|app|it) (?:must|should|needs to|has to) be (?:live|up|online))\b/i;
/** Speed of the product itself: "pages should load quickly", "customers can order quickly". */
const PRODUCT_SPEED = /\b(?:load\w*|customers|users|visitors|people|find|search|navigate|respond|reply|coming)\b/i;
const PAST = /\b(?:took|was|were|launched|finished|completed|delivered|founded|started)\b/i;
const OTHER_WORK = /\b(?:(?:another|other|previous|last|old|earlier|different)\s+(?:\p{L}+\s+)?(?:project|website|site|app|client|agency|job|one)|competitor)/iu;
const FILLER = /^(?:[\s\-*•,:()]|\b(?:actually|sorry|correction|so|and|also|please|ideally|maybe|or|rather|instead|now)\b)*$/i;

const NOTES: Partial<Record<Kind, string>> = { relative: "Relative or partial date: kept as written, not converted." };
const DOUBTS: Partial<Record<Kind, string>> = {
  numeric: "Numeric date: the day and month order should be checked.",
  range: "The length of time is approximate or a range.",
  period: "Names a period, not a delivery date.",
  event: "Depends on an event whose date is not given here.",
  vague: "Vague timing: no date or time limit.",
};

function findInClause(clause: Clause): Candidate[] {
  const { text } = clause;
  const mentions = findMentions(text, TERMS);
  if (mentions.length === 0) return [];
  let rest = text;
  for (const m of [...mentions].reverse()) rest = rest.slice(0, m.from) + rest.slice(m.to);
  const about = DELIVERY.test(text) || /\b(?:build|create|make|design|develop)\b[^,]{0,30}\b(?:website|site|app) (?:quickly|soon|urgently)\b/i.test(text) || (clause.heading !== undefined && DELIVERY.test(clause.heading)) || FILLER.test(rest);

  return mentions.flatMap((mention, index): Candidate[] => {
    const kind = mention.key as Kind;
    const lead = text.slice(0, mention.from);
    const phrase = text.slice(mention.from, mention.to);
    const selfEvident = kind === "none" || /deadline|timeline/i.test(phrase);
    if ((!about && !selfEvident) || OTHER_WORK.test(text) || aboutOthers(text, mention.from)) return [];
    if (PAST.test(lead) && !/\b(?:need|must|should|want|deadline)\b/i.test(text)) return [];
    if (kind === "vague" && /^(?:quickly|soon)$/i.test(phrase) && PRODUCT_SPEED.test(lead)) return [];

    const earliest = /\bnot (?:before|until)\b/i.test(text.slice(0, mention.to));
    const refusal = earliest || kind === "none" || /^no (?:rush|hurry)$/i.test(phrase) ? undefined : refused(text, mention);
    const doubt = (earliest ? "Sets an earliest date, not a deadline." : undefined) ?? uncertain(clause, mentions, index) ?? refusal?.doubt ?? headingDoubt(clause)
      ?? (refusal ? undefined : DOUBTS[kind]
        ?? (/\bor\b/i.test(lead.slice(-8)) || /^\s+or\b/i.test(text.slice(mention.to)) ? "Offered as one of several options." : undefined));
    const note = refusal ? undefined : NOTES[kind] ?? (kind === "date" && !/20\d\d/.test(phrase) ? "No year stated." : undefined);
    return [{
      start: clause.start + (refusal?.from ?? mention.from), end: clause.start + (refusal?.to ?? mention.to),
      type: refusal || kind === "none" ? "exclusion" : "requirement",
      key: phrase.toLowerCase().replace(/^(?:by|before|on) (?:the )?/, ""), doubt, note, distinct: true,
    }];
  });
}

/** A comparable form of a firm deadline, or undefined for vague and event wording. */
function firm(item: RequirementItem): { day?: string; year?: string; other?: string } | undefined {
  if (item.type !== "requirement") return;
  const quote = item.evidence[0].text;
  const [kind] = findMentions(quote, TERMS);
  if (!kind || !["date", "numeric", "limit", "relative"].includes(kind.key)) return;
  const month = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?/i.exec(quote)?.[1]?.toLowerCase();
  const day = /\b(\d{1,2})(?:st|nd|rd|th)?\b/.exec(quote)?.[1];
  if (kind.key === "date" && month && day) return { day: `${Number(day)} ${month}`, year: /20\d\d/.exec(quote)?.[0] };
  return { other: quote.toLowerCase().replace(/^(?:by|before|on|within|in) (?:the )?/, "") };
}

function differ(a: RequirementItem, b: RequirementItem): boolean {
  const x = firm(a), y = firm(b);
  if (!x || !y) return false;
  if (x.day && y.day) return x.day !== y.day || (!!x.year && !!y.year && x.year !== y.year);
  return x.other !== y.other;
}

export const detectDeadline = (request: string): RequirementItem[] =>
  markConflicts(
    detect(request, "deadline", clauses => rejoinAbbreviations(clauses, /\b(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)$/).flatMap(findInClause)),
    differ,
    "Possibly conflicting deadlines (or separate milestones): confirm which applies.",
  );
