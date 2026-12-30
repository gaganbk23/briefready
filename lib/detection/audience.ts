import type { RequirementItem } from "@/types/briefready";
import { detect, doubtAbout, NEGATION, trimEnd, type Candidate, type Clause } from "./shared";

/**
 * Groups of people. Plurals only, on purpose: "for my client" or "for a dentist"
 * usually names who is paying, not who the project is meant to reach.
 */
const PEOPLE = new Set(("students professionals parents children kids customers clients owners businesses people users visitors patients members " +
  "teenagers teens adults seniors families tourists residents developers teachers farmers couples women men travellers travelers homeowners " +
  "buyers shoppers readers donors volunteers employees staff startups companies freelancers entrepreneurs brides gamers athletes jobseekers seekers " +
  "diners guests subscribers graduates doctors designers locals foodies beginners retirees players drivers tenants landlords vendors sellers artists creators everyone anyone").split(" "));

const MADE = "(?:website|web site|site|app|application|page|platform|store|shop|product|project|service|course|logo|brochure|flyer|it)";
const ADVERB = "(?:(?:mainly|primarily|mostly|only|specifically|also|usually|not)\\s+)*";

/** Each pattern ends where the description of the audience begins. */
const TRIGGERS: readonly RegExp[] = [
  // "The website is for ...", "an app for ...", "It is designed for ..."
  new RegExp(`\\b${MADE}(?:'s|\\s+is|\\s+will be)?\\s+${ADVERB}(?:for|aimed at|designed for|intended for|meant for|targeted at|built for|targeting)\\s+`, "gi"),
  // "Our main customers are ...", "Target audience: ..."
  new RegExp(`\\b(?:target audience|audience|target (?:market|customers|users)|(?:our|my|the)\\s+(?:(?:main|primary|core|ideal|typical|target)\\s+)?(?:customers|users|clients|visitors|readers))\\s*(?:\\bare\\b|\\bis\\b|\\bwill be\\b|\\bwould be\\b|\\bincludes?\\b|:)\\s*${ADVERB}`, "gi"),
  // "We want to target ...", "The site should appeal to ..."
  /\b(?:(?:want|need|hope|aim|like|trying|looking) to (?:target|reach|attract|appeal to)|(?:should|will|must) (?:appeal to|target|attract)|targeting|aimed at)\s+/gi,
];

const STOP = /[()]|\s+[-–—]\s+|,?\s+(?:not|rather than|instead of)\b|\s+(?:so|because|where|which|for|by|before|through|with a (?:website|site|app))\b|\s+and\s+(?=(?:we|i|it|should|can|will|to)\b)/i;
const SEPARATOR = /,\s*(?:(?:and|or)\s+)?|\s+(?:and|or|&)\s+/gi;

/** The head noun: "parents with young children" is about parents. */
function isPeople(part: string): boolean {
  const head = part.split(/\s+(?:with|who|whose|in|aged|from|of|to|that|looking|between|over|under|near|like)\b/i)[0] ?? "";
  return PEOPLE.has(head.trim().split(/\s+/).pop()?.toLowerCase() ?? "");
}

/** The reverse order: "Parents are our main users." */
const REVERSED = /^\W*(?:(?:mostly|mainly|usually)\s+)?(?:(?:the|our|my)\s+)?(?!(?:these|those|they)\b)([^,:]{2,60}?)\s+(?:are|will be)\s+(?:our|the)\s+(?:(?:main|primary|target|core|typical|ideal)\s+)?(?:users|customers|audience|visitors|readers|clients)\b/di;

function findInClause(clause: Clause): Candidate[] {
  const found: Candidate[] = [];
  const { text } = clause;

  const reversed = REVERSED.exec(text);
  if (reversed && reversed[1]!.split(SEPARATOR).every(isPeople) && !NEGATION.test(reversed[1]!)) {
    const [from, to] = reversed.indices![1]!;
    found.push({
      start: clause.start + from, end: clause.start + to, type: "requirement",
      key: reversed[1]!.toLowerCase(), doubt: doubtAbout(clause, text),
    });
  }
  for (const trigger of TRIGGERS) {
    for (const match of text.matchAll(trigger)) {
      const after = match.index + match[0].length;
      const determiners = /^(?:(?:the|our|my|their|all|a|an)\s+)*/i.exec(text.slice(after))?.[0] ?? "";
      const from = after + determiners.length;
      let rest = text.slice(from);
      rest = rest.slice(0, STOP.exec(rest)?.index ?? rest.length);
      // "students to find hostels" stops at "to"; "people who want to learn" does not.
      if (!/\bwho\b/i.test(rest)) rest = rest.split(/\s+to\b/i)[0] ?? "";

      // Keep list items while each one is still a group of people.
      let accepted = 0;
      let partStart = 0;
      for (const separator of [...rest.matchAll(SEPARATOR), undefined]) {
        const partEnd = separator ? separator.index : rest.length;
        if (!isPeople(rest.slice(partStart, partEnd).replace(/[.:!?]+\s*$/, ""))) break;
        accepted = partEnd;
        if (separator) partStart = separator.index + separator[0].length;
      }
      if (accepted === 0) continue;
      const phrase = rest.slice(0, accepted);
      // "attract more customers" is a goal, not a description of an audience.
      if (/^(?:more\s+(?:\p{L}+\s+)?|new\s+)?(?:customers|clients|visitors|users|people)$/iu.test(phrase.trim()) && /attract|reach|target/i.test(match[0])) continue;

      const windowStart = Math.max(0, match.index - 20);
      const negation = NEGATION.exec(text.slice(windowStart, from));
      const start = negation ? windowStart + negation.index : from;
      const doubt = doubtAbout(clause, `${text.slice(0, from)} ${phrase}`)
        ?? (/\bor\b/i.test(phrase) ? "Offered as one of several options." : undefined);
      found.push({
        start: clause.start + start, end: clause.start + trimEnd(text, start, from + accepted),
        type: negation ? "exclusion" : "requirement", key: phrase.trim().toLowerCase(), doubt,
      });
    }
  }
  return found;
}

export const detectAudience = (request: string): RequirementItem[] =>
  detect(request, "audience", clauses => clauses.flatMap(findInClause));
