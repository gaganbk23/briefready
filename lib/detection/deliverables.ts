import type { RequirementItem } from "@/types/briefready";
import { detect, doubtAbout, NEGATION, type Candidate, type Clause } from "./shared";

/** Longer names come first so "logo design" wins over "logo". */
const NOUN = "(?:e-?commerce (?:website|web ?site|site|store|shop|platform|app)|online (?:store|shop)|web ?store|company portfolio(?: (?:website|site))?|portfolio (?:website|web ?site|site)|portfolio|(?:website|web ?site|site|app) redesign|redesign of (?:our|my|the) (?:website|web ?site|site|app|logo)|website design|web design|landing pages?|one-page (?:website|site)|(?:mobile|web|ios|android) app(?:lication)?s?|web ?sites?|site|apps?|application|logo design|logos?|brand identity|brochures?|flyers?|posters?|business cards?|banners?|newsletter(?! (?:sign-?up|subscription))|pitch deck|presentation|promotional video|video|redesign)(?![\\p{L}\\p{N}'-])";
/** Words that can never describe a deliverable, so a match cannot stretch across them. */
const NOT_A_DESCRIPTION = "(?:to|of|for|on|in|with|and|or|the|a|an|our|my|your|their|his|her|its|it|is|are|be|that|this|these|from|at|by|into|about|more|no|not|than|like|you|us|me|we|i|people|customers|users|someone|help|have)(?![\\p{L}'-])";
const MODIFIERS = `(?:(?!${NOT_A_DESCRIPTION})[\\p{L}\\p{N}][\\p{L}\\p{N}'-]*\\s+){0,3}?`;
/** Group 1 is the determiner, group 2 the client's own name for the output. */
const ITEM = `((?:(?:a|an|some|another|one|two|three|\\d+|the|our|my)\\s+)?)(${MODIFIERS}${NOUN})`;

const item = (lead: string, tail = "") => new RegExp(`${lead}${ITEM}${tail}`, "diu");
const all = (pattern: RegExp) => new RegExp(pattern, "dgiu");

const SUBJECT = "(?:^\\W*(?:(?:hi|hello)\\W+)?(?:(?:also|and|please)\\s+)?|\\b(?:i|we)(?:'m|'re|'d)?(?:\\s+(?:am|are|also|really|just|now|would|will|do|definitely|currently|urgently|only|don't|do not|not|won't|might|may|could|maybe|probably|possibly))*\\s+|\\b(?:i|we)(?:'m|'re| am| are)\\s+(?:a|an)\\s+[\\p{L} -]{1,30}?\\s+(?=looking for)|\\b(?:our|my) \\p{L}+ (?:also )?|\\band\\s+(?:also\\s+)?)";
const ASKING = "(?:^\\W*(?:please\\s+)?|\\b(?:please|can you|could you|would you|will you|you to|us to|to|might|may|help (?:me|us)|and)\\s+(?:(?:please|also)\\s+)?)";

type Kind = "need" | "make" | "other";
const PATTERNS: readonly { readonly kind: Kind; readonly pattern: RegExp }[] = [
  // "We need ...", "I'm looking for ..."
  { kind: "need", pattern: all(item(`${SUBJECT}(?:needs?|wants?|requires?|like|looking for)\\s+(?:(?:only|just|also)\\s+)?`)) },
  // "Build a ...", "Can you design us a ..."
  { kind: "make", pattern: all(item(`${ASKING}(?:build|create|make|design|develop|produce|set up|put together|launch)\\s+(?:(?:me|us)\\s+)?`)) },
  { kind: "other", pattern: all(item("\\b(?:no need for|not looking for|without)\\s+")) },
  // "..., not an app"
  { kind: "other", pattern: all(item(",\\s*not\\s+(?=(?:a|an)\\s)")) },
  // "A logo is needed"
  { kind: "other", pattern: all(item("(?:^|,\\s*)\\s*", "(?=\\s+(?:is|are)\\s+(?:also\\s+)?(?:needed|required))")) },
  // A short line that is only the output: "Website redesign for our clinic."
  { kind: "other", pattern: all(new RegExp(`^[\\s\\-*•]*(?:\\d+[.)]\\s*)?(?:(?:also|and|plus)\\s+)?((?:(?:a|an)\\s+${MODIFIERS}|no\\s+)?)((?:new\\s+)?${NOUN})(?=\\s*(?:$|,|for\\b))`, "diu")) },
  // "Deliverables: website, logo"
  { kind: "other", pattern: all(item("^\\W*deliverables?\\s*:\\s*")) },
];

/** "redesign our website" and "our website redesigned" are kept whole, verb included. */
const REDO: readonly RegExp[] = [
  new RegExp(`${ASKING}((?:redesign|revamp|rebuild|refresh|rework|update|moderni[sz]e)\\s+(?:our|my|the)\\s+(?:(?:old|current|existing)\\s+)?${NOUN})`, "dgiu"),
  new RegExp(`\\b(?:need|want|like)\\s+((?:our|my|the)\\s+${MODIFIERS}${NOUN}\\s+(?:redesigned|rebuilt|revamped|refreshed|updated))`, "dgiu"),
];

/** ", a logo" or " and a mobile app" after the first item. */
const NEXT_ITEM = new RegExp(`(?:,\\s*(?:(?:and|or|plus)\\s+)?|\\s+(?:and|or|plus|&|as well as)\\s+)((?:(?:also|maybe|possibly|perhaps|just|only|then)\\s+)*)(?:(?:a|an|some|another)\\s+|(?=${MODIFIERS}(?:logos|brochures|flyers|posters|business cards|banners|videos)\\b))(${MODIFIERS}${NOUN})`, "dgiu");
const LIST_BREAK = /\b(?:we|i|they|he|she|it|is|are|has|have|that|which|where|so|because|like|with|to|of)\b/i;

/** What may follow the noun for it to clearly be the thing asked for. */
const CLEAR_END = /^(?:\s*$|\s*[,.:!?()"\-–—&/]|\s+(?:for|to|that|which|and|or|with|so|by|before|as|in|on|where|like|too|also|please|because|if|later|soon|asap|urgently|quickly|shortly|next|this|from|using|of|maybe|perhaps|possibly|instead|now|first|is|are|would|should|will|plus|selling|showing|showcasing|promoting|featuring|listing|offering)\b)/i;
/** Here the noun only describes something else: "a website designer", "a video section". */
const OTHER_THING = /^[\s-]+(?:design|designer|developer|content|copy|text|section|button|form|hosting|maintenance|traffic|team|features?|updates?|support|editor|editing|files?|icon|page|link|address|account|agency|company)\b/i;
const EXISTING = /\b(?:already (?:have|has|got)|last year|previously|used to)\b/i;

interface Match { from: number; to: number; negatedAt?: number; alternative?: boolean; lead: string }

function toCandidate(clause: Clause, { from, to, negatedAt, alternative, lead }: Match): Candidate | undefined {
  const { text, heading } = clause;
  const after = text.slice(to);
  if (OTHER_THING.test(after)) return;
  const phrase = text.slice(from, to).toLowerCase();
  if (/^(?:great|nice|good|lovely|beautiful|amazing|awesome|cool) /.test(phrase)) return;

  const tail = after.split(/,|\s+and\s+/i)[0] ?? "";
  let doubt = doubtAbout(clause, `${lead} ${text.slice(from, to)}${tail}`);
  if (!doubt && alternative) doubt = "Offered as one of several options.";
  if (!doubt && !CLEAR_END.test(after)) doubt = "The words around it may change its meaning.";
  if (!doubt && negatedAt !== undefined && /\b(?:complex|fancy|big|huge|expensive|full)\b/.test(phrase)) doubt = "Rules out one kind, not necessarily the whole output.";
  // A bullet under a heading that does not clearly ask for something.
  if (!doubt && heading && (NEGATION.test(heading) || !/need|want|require|deliverables|looking for|please/i.test(heading))) doubt = "Listed under a heading that does not clearly request it.";

  return {
    start: clause.start + (negatedAt ?? from), end: clause.start + to,
    type: negatedAt === undefined ? "requirement" : "exclusion",
    key: phrase.replace(/^new /, ""), doubt, distinct: negatedAt !== undefined,
  };
}

function findInClause(clause: Clause): Candidate[] {
  const { text } = clause;
  const matches: Match[] = [];

  for (const { kind, pattern } of PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const [determiner = "", phrase = ""] = [match[1], match[2]];
      const [from, to] = match.indices![2]!;
      const lead = text.slice(0, from);
      const definite = /^(?:the|our|my)\s/i.test(determiner);
      // "I need the website to be fast" is about a site, not a request for one.
      if (kind === "need" && definite) continue;
      if (kind === "make" && definite && (/\bmake\s+(?:(?:me|us)\s+)?(?:the|our|my)\s/i.test(match[0]) || !CLEAR_END.test(text.slice(to)))) continue;
      // "Customers can create a video" describes a feature.
      if (kind === "make" && /\b(?:users|customers|visitors|people|students|members)\b[^,]{0,30}\b(?:build|create|make|design)/i.test(match[0] + lead)) continue;
      if (/^\s*and\b/i.test(match[0]) && !/\b(?:i|we)\b/i.test(lead)) continue;
      if (EXISTING.test(lead) || !phrase) continue;

      // Look for "don't", "no", "without" between the last comma and the item.
      const sincePause = lead.slice(Math.max(lead.lastIndexOf(",") + 1, lead.length - 40));
      const negation = NEGATION.exec(sincePause);
      const negatedAt = negation ? lead.length - sincePause.length + negation.index : undefined;
      matches.push({ from, to, negatedAt, lead });

      // Carry the same request across a list.
      let previous = matches[matches.length - 1]!;
      for (const next of text.matchAll(NEXT_ITEM)) {
        if (next.index < previous.to) continue;
        if (LIST_BREAK.test(text.slice(previous.to, next.index))) break;
        const [nextFrom, nextTo] = next.indices![2]!;
        const negated = previous.negatedAt !== undefined && !/\b(?:just|only)\b/i.test(next[1] ?? "");
        const alternative = !negated && /\bor\b/i.test(next[0]);
        if (alternative) previous.alternative = true;
        // A negated list item is quoted from the original "don't".
        previous = { from: nextFrom, to: nextTo, negatedAt: negated ? previous.negatedAt : undefined, alternative, lead: `${lead} ${next[1] ?? ""}` };
        matches.push(previous);
      }
    }
  }

  for (const pattern of REDO) {
    for (const match of text.matchAll(pattern)) {
      const [from, to] = match.indices![1]!;
      const lead = text.slice(0, from);
      const negation = NEGATION.exec(lead.slice(-30));
      matches.push({ from, to, lead, negatedAt: negation ? Math.max(0, lead.length - 30) + negation.index : undefined });
    }
  }

  return matches.flatMap(match => toCandidate(clause, match) ?? []);
}

/** "The website should ..." implies a website but does not ask for one: kept as unclear. */
function findMentions(clause: Clause): Candidate[] {
  const mention = new RegExp(`\\b(?:the|this)\\s+((?:new\\s+)?${NOUN})(?=\\s+(?:should|must|will|needs to|has to|is (?:for|meant|designed|intended|aimed)))`, "dgiu");
  return [...clause.text.matchAll(mention)].map(match => {
    const [from, to] = match.indices![1]!;
    return { start: clause.start + from, end: clause.start + to, type: "requirement", key: (match[1] ?? "").toLowerCase(), doubt: "Mentioned, but not directly asked for." };
  });
}

export const detectDeliverables = (request: string): RequirementItem[] =>
  detect(request, "deliverables", clauses => {
    const asked = clauses.flatMap(findInClause);
    return asked.length > 0 ? asked : clauses.flatMap(findMentions);
  });
