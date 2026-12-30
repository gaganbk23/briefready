import type { RequirementItem } from "@/types/briefready";
import { detect, doubtAbout, NEGATION, trimEnd, type Candidate, type Clause } from "./shared";

/** Verbs that describe an outcome. "Build" or "create" alone describe a deliverable, not a goal. */
const VERB = "(?:(?:increase|grow|boost|improve|generate|attract|reach(?! out)|showcase|promote|sell|reduce|raise|drive|expand|help|let|allow|enable|display|educate|inform|encourage|collect|gain|win|retain|advertise|market|strengthen|establish|streamline|simplify|automate)(?:s|es)?\\b(?!\\s+you\\b)|get more\\b|makes? it (?:easier|easy|simple)\\b|build (?:trust|awareness|credibility|our (?:brand|community|reputation))\\b)";
const PRODUCT = "(?:website|web site|site|app|application|page|platform|store|shop|portfolio|redesign|project)";
const RESULTS = "(?:sales|customers|clients|enquiries|inquiries|leads|bookings|orders|visitors|traffic|sign-?ups|members|donations)";

/** Each pattern ends where the objective itself begins. */
const TRIGGERS: readonly RegExp[] = [
  // "We want to ...", "I'd like to ...", "We're looking to ..."
  new RegExp(`\\b(?:i|we)(?:'d|'re|'m)?(?:\\s+(?:also|really|just|mainly|primarily|mostly|now|would|might|may|could|maybe|probably|am|are|do not|don't|not))*\\s+(?:want|need|like|hope|aim|plan|wish|intend|looking|hoping|trying|aiming|planning)\\s+to\\s+(?=${VERB})`, "gi"),
  // "Our team wants to ..."
  new RegExp(`\\b(?:our|the)\\s+(?:team|company|business|school|organisation|organization)\\s+(?:wants|needs|hopes|aims|plans)\\s+to\\s+(?=${VERB})`, "gi"),
  // "The website should ...", "It needs to ..."
  new RegExp(`\\b(?:${PRODUCT}|it)\\s+(?:should|will|must|needs to|has to|is to|is meant to|is designed to|is intended to|would)(?:\\s+(?:also|not))*\\s+(?=${VERB})`, "gi"),
  // "a website to ...", "an app that helps ..."
  new RegExp(`\\b${PRODUCT}(?:\\s+for\\s+[\\p{L}'-]+(?:\\s+[\\p{L}'-]+){0,2}?)?\\s+(?:to|that(?:\\s+(?:can|will|should))?)\\s+(?=${VERB})`, "giu"),
  new RegExp(`\\bin order to\\s+(?=${VERB})`, "gi"),
  // "Our goal is ...", "Objective: ..."
  /\b(?:goal|objective|aim|purpose)(?:\s+of\s+[^:]{0,30}?)?\s*(?:\bis\b|:)\s*(?!(?:not\s+)?(?:yet|sure|decided|unclear|unknown))(?:not\s+)?(?:to\s+)?/gi,
  // "so that customers can ..."
  /\bso(?: that)?\s+(?=(?:(?:our|the)\s+)?(?:customers|clients|people|users|visitors|students|patients|members|parents|guests|shoppers|they)\s+(?:can|could|are able to)\b)/gi,
  // "we want more enquiries"
  new RegExp(`\\b(?:want|need|like|looking for)\\s+(?=more\\s+(?:online\\s+)?${RESULTS}\\b)`, "gi"),
];

/** Where an objective stops: a reason, a new statement or a date. */
const STOP = /[()]|\s+[-–—]\s+|,?\s+(?:because|so that|so|before|after|while)\b|,?\s+and\s+(?=(?:i|we|it|they|the|can|could|please)\b)|,\s*(?=(?:i|we|it|the|our|they|can|could|please)\b)|\s+by\s+(?=(?:next|the end|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|\d{1,2}(?:st|nd|rd|th)))/i;

/** Joins two separate objectives: "promote our services and generate more enquiries". */
const JOIN = new RegExp(`(?:,\\s*(?:(?:and|or)\\s+)?|\\s+(?:and|or|&)\\s+)(?:(?:also|maybe|possibly|perhaps)\\s+)*(to\\s+)?(?=${VERB})`, "gi");

function findInClause(clause: Clause): Candidate[] {
  const found: Candidate[] = [];
  const { text } = clause;
  for (const trigger of TRIGGERS) {
    for (const match of text.matchAll(trigger)) {
      const from = match.index + match[0].length;
      const rest = text.slice(from);
      const objective = rest.slice(0, STOP.exec(rest)?.index ?? rest.length);

      const windowStart = Math.max(0, match.index - 20);
      const negation = NEGATION.exec(text.slice(windowStart, from));
      const lead = text.slice(0, from);

      // Split "X and Y". After "help customers ..." only a repeated "to" starts a new goal.
      const takesPerson = /^(?:help|let|allow|enable|make)/i.test(objective);
      const joins = [...objective.matchAll(JOIN)].filter(j => !takesPerson || j[1]);
      const alternatives = joins.some(j => /\bor\b/i.test(j[0]));
      let partStart = 0;
      let joiner = "";
      [...joins, undefined].forEach(join => {
        const partEnd = join ? join.index : objective.length;
        const phrase = objective.slice(partStart, partEnd);
        const start = negation && partStart === 0 ? windowStart + negation.index : from + partStart;
        const end = trimEnd(text, start, from + partEnd);
        const doubt = doubtAbout(clause, `${lead} ${joiner} ${phrase}`)
          ?? (alternatives ? "Offered as one of several options." : undefined);
        found.push({ start: clause.start + start, end: clause.start + end, type: negation ? "exclusion" : "requirement", key: phrase.trim().toLowerCase(), doubt });
        if (join) {
          joiner = join[0];
          partStart = join.index + join[0].length;
        }
      });
    }
  }
  return found;
}

export const detectGoals = (request: string): RequirementItem[] =>
  detect(request, "goal", clauses => clauses.flatMap(findInClause));
