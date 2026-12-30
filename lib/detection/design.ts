import type { RequirementItem } from "@/types/briefready";
import { aboutOthers, markConflicts, refused, uncertain } from "./context";
import { findMentions, headingDoubt, term, type Term } from "./mentions";
import { detect, type Candidate, type Clause } from "./shared";

const COLOUR = "(?:(?:dark|light|pale|bright|deep|navy|sky|royal|forest|olive) )?(?:navy|blue|white|black|red|green|yellow|orange|purple|violet|pink|brown|gr[ae]y|beige|cream|teal|turquoise|maroon|gold(?:en)?|silver)";
const COLOURS = `(?:${COLOUR}(?:(?:\\s*,\\s*|\\s+and\\s+|\\s*&\\s*|\\s+|-)${COLOUR})*|#(?:[0-9a-f]{6}|[0-9a-f]{3}))`;
const COLOUR_USE = "colou?rs?(?: (?:scheme|palette|theme))?|palette|scheme|theme|backgrounds?|accents?|buttons?|headings?|headers?|design|look";
/** Recognisable styles, specific enough to act on. */
const STYLE = "minimalist(?:ic)?|minimal|corporate|flat|retro|vintage|playful|elegant|luxur(?:y|ious)|industrial|rustic|futuristic|traditional";
const VAGUE = "modern|attractive|beautiful|nice(?:[- ]looking)?|good[- ]looking|pretty|stylish|cool|clean|fresh|sleek|appealing|eye[- ]catching|amazing|awesome|great|premium|unique|professional|simple|creative|impressive|classy";
const LOOK = "design|look(?: and feel)?|appearance|style|feel|aesthetic|theme|interface|layout|vibe";
const CUE = "(?:make (?:it|the (?:website|site|app|design)) (?:look |feel )?|(?:should|must) (?:look|feel)(?: more)? |(?:design|website|site) should be |(?:look|feel)s? (?:more )?|something )(?:(?:very|more|really|quite|a bit|too) )?";
const described = (words: string, leading = words) =>
  `(?:${CUE})?(?:(?:${leading})(?:,\\s*|\\s+and\\s+|\\s+))*(?:${words})[- ](?:${LOOK}|website|web site|site)|${CUE}(?:${words})(?:\\s*(?:,|and)\\s*(?:${words}))*`;

export const TERMS: readonly Term[] = [
  term("theme:dark", "(?:dark|black) (?:theme|mode|design|interface|background|colou?r scheme)s?"),
  term("theme:light", "(?:light|white) (?:theme|mode|design|interface|background|colou?r scheme)"),
  term("colour", `${COLOURS}(?: (?:and )?(?:${COLOUR_USE}))+|(?<=\\b(?:use|prefer|in|colou?rs?(?: (?:are|should be|to be|of))?:?) |(?<=\\bavoid ))${COLOURS}(?=\\s*(?:$|,|colou?rs?))`),
  term("reference", "(?:(?:the )?same|(?:a )?similar) (?:(?:visual )?(?:style|look|design|layout|feel|appearance)(?: and feel)?) (?:as|to) (?:(?:this|that|the|our|my) )?[^,;]*?(?:website|site|app|https?://\\S+?|[\\w-]+\\.(?:com|in|org|net|io)\\b)(?=[.,;!?]?(?:\\s|$))"
    + "|(?:(?:look|design|style)s? (?:it )?(?:like|similar to)|make (?:it|the (?:site|website|app)) like|inspired by|reference(?: (?:website|site))?:?) (?:(?:this|that|the) )?(?:https?://\\S*[^\\s.,;!?]|(?:www\\.)?[\\w-]+\\.(?:com|in|org|net|io)\\b|[^,;]*?\\b(?:website|site|app)\\b)"),
  term("branding", "(?:(?:our|the|my) )?(?:(?:existing|current) )?(?:brand(?:ing)? (?:guidelines?|book|manual|colou?rs?|fonts?|identity)|style guide|branding)|match(?:es|ing)? (?:our|the) (?:existing )?logo"),
  term("typography", "(?:(?:[\\w-]+) )?typography|sans[- ]serif(?: (?:fonts?|typeface))?|serif (?:fonts?|typeface)|(?:large|larger|big|bold|readable|clean|modern|nice) (?:fonts?|typeface|text size)"
    + "|(?:Arial|Roboto|Inter|Poppins|Montserrat|Lato|Helvetica|Open Sans|Georgia|Times New Roman|Verdana)(?: (?:font|typeface))?|fonts? (?:should be|must be|:) ?[A-Z][\\w ]*?(?=$|,)"),
  term("layout", "(?:(?:single|one|two|three)[- ]column|grid|card[- ]based|full[- ]width|one[- ]page|sidebar) (?:layout|design)|(?:sticky|fixed) (?:header|navigation)|rounded (?:buttons?|corners)|(?:large|big) buttons?|(?:lots of |plenty of )?white ?space|(?:(?:simple|clean|clear) )?layout"),
  term("style", described(STYLE, `${STYLE}|${VAGUE}`)),
  term("vague", described(VAGUE)),
];

const VAGUE_WORD = new RegExp(`\\b(?:${VAGUE})\\b`, "i");
const SPECIFIC_WORD = new RegExp(`\\b(?:${STYLE})\\b`, "i");

function findInClause(clause: Clause): Candidate[] {
  const { text } = clause;
  const mentions = findMentions(text, TERMS);
  return mentions.flatMap((mention, index): Candidate[] => {
    if (aboutOthers(text, mention.from)) return [];
    const phrase = text.slice(mention.from, mention.to);
    const lead = text.slice(0, mention.from);
    const refusal = refused(text, mention);
    let doubt = uncertain(clause, mentions, index) ?? refusal?.doubt ?? headingDoubt(clause);
    let note: string | undefined;
    if (!doubt && !refusal) {
      if (mention.key === "vague" || (mention.key === "typography" && /^(?:clean|modern|nice|readable)\b|^typography$/i.test(phrase))
        || (mention.key === "layout" && /^(?:(?:simple|clean|clear) )?layout$/i.test(phrase))
        || (mention.key === "style" && VAGUE_WORD.test(phrase) && !SPECIFIC_WORD.test(phrase))) doubt = "Vague design wording: it does not say what to do.";
      else if (mention.key === "reference" && !/https?:|\.(?:com|in|org|net|io)\b/i.test(text)) doubt = "The reference is not identified by name or address.";
      else if (mention.key !== "branding" && /\b(?:current|existing|old)\b|\b(?:website|site|app|logo) (?:has|uses|is)\b/i.test(lead)) doubt = "Describes something that already exists.";
      else if (/\bor\b/i.test(lead.slice(-8)) || /^\s+or\b/i.test(text.slice(mention.to))) doubt = "Offered as one of several options.";
      else if (mention.key === "style" && VAGUE_WORD.test(phrase.replace(/professional/i, ""))) note = "Part of this wording is vague; only the named style is specific.";
      else if (mention.key === "branding") note = "The brand material itself is still needed.";
    }
    const key = mention.key.startsWith("theme:") ? mention.key : `${mention.key}:${phrase.toLowerCase()}`;
    return [{
      start: clause.start + (refusal?.from ?? mention.from), end: clause.start + (refusal?.to ?? mention.to),
      type: refusal ? "exclusion" : "requirement", key, doubt, note, distinct: true,
    }];
  });
}

const themeOf = (item: RequirementItem) => /\b(dark|light|black|white) (?:theme|mode)\b/i.exec(item.evidence[0].text)?.[1]?.toLowerCase().replace("black", "dark").replace("white", "light");

export const detectDesign = (request: string): RequirementItem[] =>
  markConflicts(
    detect(request, "design", clauses => clauses.flatMap(findInClause)),
    (a, b) => a.type === "requirement" && b.type === "requirement" && !!themeOf(a) && !!themeOf(b) && themeOf(a) !== themeOf(b),
    "Asks for both a dark and a light theme.",
  );
