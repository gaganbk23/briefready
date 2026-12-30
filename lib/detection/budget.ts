import { prepareAnalysisInput, toOriginalSpan } from "../analysisInput";
import type { RequirementDetails, RequirementItem } from "@/types/briefready";
import { aboutOthers, markConflicts, rejoinAbbreviations, uncertain } from "./context";
import { headingDoubt } from "./mentions";
import { detect, type Candidate, type Clause } from "./shared";

/** Amounts are quoted as written. Currencies are never converted. */
const PREFIX = "(?:₹|US\\$|\\$|€|£|¥|\\b(?:Rs\\.?|INR|USD|EUR|GBP|AED|AUD|CAD|SGD|JPY))";
const WORD = "(?:rupees?|dollars?|euros?|pounds?(?: sterling)?|dirhams?|yen|INR|USD|EUR|GBP|AED|AUD|CAD|SGD|JPY)\\b";
const SCALE = "(?:\\s?(?:lakhs?|lacs?|crores?|thousand|million|k)\\b)";
const NUMBER = `(?:\\d+(?:,\\d{2,3})*(?:\\.\\d+)?|(?:a|one|two|three|four|five|ten)(?=\\s(?:lakh|lac|crore)))`;
const ONE = `(?:${PREFIX}\\s?)?(?<![\\d.,+/])${NUMBER}(?![\\d])${SCALE}?(?:\\s?/-)?(?:\\s?${WORD})?`;
const AMOUNT = new RegExp(`(?:\\bbetween\\s+${ONE}\\s+and\\s+${ONE}|${ONE}(?:\\s*(?:-|–|\\bto\\b)\\s*${ONE})?)`, "giu");
const MONEY = new RegExp(`${PREFIX}|${WORD}|\\d${SCALE}|\\b(?:lakh|lac|crore)`, "iu");
const CURRENCY = new RegExp(`${PREFIX}|\\b${WORD}`, "iu");

/** Wording that belongs in the quotation, just before the amount. */
const LEAD_IN = /(?:(?:(?:can(?:not|'t)?|will not|won't|do not|don't)\s+(?:spend|afford|pay|exceed|go)\s+)?(?:(?:no|not)\s+more than|(?:should|must|may)\s+not\s+(?:exceed|cross|go (?:above|over|beyond))|more than|above|over|beyond|exceed(?:ing)?)|(?:can(?:not|'t)|will not|won't)\s+(?:spend|afford|pay)|at (?:most|least)|up ?to|under|below|within|maximum(?: of)?|max\.?|minimum(?: of)?|around|about|approximately|approx\.?|roughly|~|not|isn't|rather than|instead of)\s*$/i;
const BUDGET = /\b(?:budget\w*|spend(?:ing)?|allocat\w+|set aside|afford|(?:can|will|able to|willing to) pay|(?:cost|price)\s+(?:should|must)\s+(?:not|be)|keep (?:it|the cost|costs) (?:under|within|below))\b/i;
const NOT_PROJECT = /\b(?:salar(?:y|ies)|wages?|rent|revenue|turnover|sales|we (?:sell|charge)|priced|(?:marketing|advertising|ad) budget|per (?:item|piece|kg|order|head|person))\b/i;
/** A number counting something else. */
const COUNTS = /^\s*(?:%|(?:\p{L}+\s)?(?:pages?|products?|items?|days?|weeks?|months?|hours?|years?|users?|visitors?|people|customers?|employees|sq|january|february|march|april|may|june|july|august|september|october|november|december)\b)/iu;
const VAGUE = /\b(?:(?:flexible|small|limited|tight|low|modest|reasonable|decent)\s+budget|budget\s+(?:is|isn't|remains)\s+(?:(?:quite|very|fairly|a bit|not)\s+){0,2}(?:flexible|open|small|limited|tight|low|(?:a )?(?:concern|problem|issue|constraint)|(?:yet )?(?:decided|fixed|finali[sz]ed|set|confirmed))|budget\s+(?:is\s+)?(?:to be (?:decided|confirmed)|undecided|tbd)|(?:haven't|have not|not)\s+(?:yet\s+)?(?:decided|fixed|finali[sz]ed|set)\s+(?:on\s+)?(?:(?:our|the|a)\s+)?budget(?:\s+yet)?|no (?:fixed |set |specific )?budget(?: yet)?)\b/giu;

function findInClause(clause: Clause, record: (from: number, to: number, amount: string) => void): Candidate[] {
  const { text } = clause;
  const context = `${clause.heading ?? ""} ${text}`;
  if (NOT_PROJECT.test(context) && !/\b(?:project|website) budget\b/i.test(text)) return [];

  const found: Candidate[] = [...text.matchAll(VAGUE)].filter(m => !aboutOthers(text, m.index)).map(m => ({
    start: clause.start + m.index, end: clause.start + m.index + m[0].length, type: "requirement",
    key: m[0].toLowerCase(), doubt: "No amount is committed.", distinct: true,
  }));

  for (const match of text.matchAll(AMOUNT)) {
    const amount = match[0].trimEnd();
    const to = match.index + amount.length;
    const lead = text.slice(0, match.index);
    const money = MONEY.test(amount);
    const inContext = BUDGET.test(context);
    const bareValue = Number(amount.replace(/,/g, ""));
    // A number alone needs budget wording, and must not look like a year, count or phone number.
    if (!money && (!inContext || !(bareValue >= 1000) || /^(?:(?:19|20)\d\d|\d{9,})$/.test(amount))) continue;
    if (COUNTS.test(text.slice(to)) || /\b(?:call|phone|mobile|whatsapp|number)\b[^,]{0,12}$/i.test(lead) || aboutOthers(text, match.index)) continue;
    const aboutProject = /\b(?:website|site|project|app|logo|redesign)\b/i.test(text) || !/\p{L}{4,}/u.test(text.replace(AMOUNT, ""));
    if (!inContext && !aboutProject) continue;

    const leadIn = LEAD_IN.exec(lead);
    const from = leadIn?.index ?? match.index;
    const wording = leadIn?.[0].toLowerCase().trim() ?? "";
    const upper = /more than|above|over|beyond|exceed|most|up ?to|under|below|within|max/.test(wording)
      || /\bmax(?:imum)?\b[^,]{0,20}$/i.test(lead);
    const excluded = /^(?:not|isn't|rather than|instead of)$/.test(wording) || /^(?:can(?:not|'t)|will not|won't)\s+(?:spend|afford|pay)$/.test(wording);
    const lower = !excluded && (/least|^minimum/.test(wording) || /\bmin(?:imum)?\b[^,]{0,20}$/i.test(lead));
    const range = /^between|\d.*(?:-|–|\bto\b).*\d/i.test(amount);

    let doubt = uncertain({ ...clause, text: text.replace(/^(\s*)later\b/i, "$1     ") }, [{ key: "amount", from, to }], 0) ?? headingDoubt(clause);
    if (!doubt && !excluded) {
      if (/around|about|approx|roughly|~/.test(wording) || /^\s*(?:or so|approximately|-?ish)\b/i.test(text.slice(to))) doubt = "An approximate amount.";
      else if (!upper && /\b(?:don't|do not|doesn't|does not|no longer)\b/i.test(lead)) doubt = "Negated wording: check what the client means.";
      else if (!inContext) doubt = "An amount is stated, but not clearly as the budget.";
      else if (/\bor\b/i.test(lead.slice(-8))) doubt = "Offered as one of several options.";
    }
    record(clause.start + from, clause.start + to, amount);
    found.push({
      start: clause.start + from, end: clause.start + to, type: excluded ? "exclusion" : "requirement",
      key: `${upper ? "max" : lower ? "min" : "amount"}:${amount.toLowerCase()}`, doubt, distinct: true,
      note: excluded ? undefined : upper ? "An upper limit." : lower ? "A lower limit." : range ? "A range, not a single figure." : undefined,
    });
  }
  return found;
}

/** Comparable value of a quoted amount: "1 lakh" equals "1,00,000". Used only to spot conflicts. */
export function valueOf(item: RequirementItem) {
  const amount = item.details?.amount;
  if (!amount) return;
  const scales: Record<string, number> = { k: 1e3, thousand: 1e3, lakh: 1e5, lac: 1e5, crore: 1e7, million: 1e6 };
  const words: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 };
  const numbers = [...amount.matchAll(/(\d[\d,]*(?:\.\d+)?|\b(?:a|one|two|three|four|five|ten)\b)\s?(k\b|thousand|lakh|lac|crore|million)?/gi)]
    .map(m => (words[m[1]!.toLowerCase()] ?? Number(m[1]!.replace(/,/g, ""))) * (scales[m[2]?.toLowerCase() ?? ""] ?? 1));
  const symbol = CURRENCY.exec(amount)?.[0].toLowerCase();
  const currency = !symbol ? undefined : /₹|rs|inr|rupee/.test(symbol) ? "INR" : /\$|usd|dollar/.test(symbol) && !/aud|cad|sgd/.test(symbol) ? "USD"
    : /€|eur/.test(symbol) ? "EUR" : /£|gbp|pound/.test(symbol) ? "GBP" : symbol;
  return { low: Math.min(...numbers), high: Math.max(...numbers), currency };
}

export function clashes(a: RequirementItem, b: RequirementItem): boolean {
  const x = valueOf(a), y = valueOf(b);
  if (!x || !y) return false;
  const same = x.low === y.low && x.high === y.high && (!x.currency || !y.currency || x.currency === y.currency);
  if (a.type !== b.type) return same;
  if (a.type === "exclusion" || same) return false;
  // "At least 20k" and "at most 50k" agree with each other.
  const floor = /lower limit/.test(a.explanation ?? "") ? x : /lower limit/.test(b.explanation ?? "") ? y : undefined;
  const ceiling = /upper limit/.test(a.explanation ?? "") ? x : /upper limit/.test(b.explanation ?? "") ? y : undefined;
  return !(floor && ceiling && floor.low <= ceiling.high);
}

export function detectBudget(request: string): RequirementItem[] {
  const input = prepareAnalysisInput(request);
  const amounts = new Map<string, RequirementDetails>();
  const items = detect(request, "budget", clauses => rejoinAbbreviations(clauses, /\b(?:Rs|approx|max|min)$/i).flatMap(clause =>
    findInClause(clause, (from, to, amount) => {
      const span = toOriginalSpan(input, from, to);
      amounts.set(`budget-${span.start}-${span.end}`, { amount });
    })));
  return markConflicts(items.map(item => ({ ...item, details: amounts.get(item.id) })), clashes,
    "Conflicts with another budget statement (amounts are not converted): confirm which applies.");
}
