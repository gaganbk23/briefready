import type { RequirementItem } from "@/types/briefready";
import { detect, type Candidate, type Clause } from "./shared";
import { doubtNear, findMentions, headingDoubt, isSomeoneElses, refusalOf, term } from "./mentions";

/** "image gallery" or "photo upload" is a feature, not material to supply. */
const NOT_A_FEATURE = "(?! (?:gallery|galleries|search|carousel|slider|upload|editor|page|section|quality|message|management))";

export const TERMS = [
  term("text", `(?:(?:website|web) )?(?:text|wording|written content)${NOT_A_FEATURE}|(?<=\\b(?:the|all|website|web|some|our|your|my|marketing) )copy|copywriting`),
  term("product descriptions", "product descriptions?"),
  term("service descriptions", "(?:service descriptions?|descriptions of (?:our|the) services)"),
  term("blog articles", "blog (?:articles?|posts?|content)"),
  term("company information", "(?:company|business) (?:information|info|details|profile|history)"),
  term("product catalogue", "(?:product )?catalog(?:ue)?s?"),
  term("menu information", `menu (?:information|items|details|prices)|(?<=\\b(?:our|the) )menu${NOT_A_FEATURE}(?! bar)(?! (?:text|wording|copy|content|photos?|photographs?|images?|pictures?)\\b)`),
  term("photos", `(?:(?:product|team|company) )?(?:photos?|photographs?|images?|pictures?)${NOT_A_FEATURE}`),
  term("videos", "videos|video (?:footage|content|clips?)"),
  term("testimonials", `testimonials${NOT_A_FEATURE}`),
  term("content", `(?:(?:website|web) )?content${NOT_A_FEATURE}`),
];
/** Also deliverables, so they count as content only when supplied or already existing. */
export const ASSETS = [term("brochure", "(?:company )?brochures?"), term("logo", "logo(?! design)"), term("flyer", "flyers?")];

const VERB = "(?:provide|supply|send|share|give|write|prepare|take|shoot|create|arrange|upload|source|handle|sort out)";
type Supplier = "client" | "you" | "both";
const SUPPLIERS: readonly { readonly who: Supplier; readonly pattern: RegExp }[] = [
  { who: "both", pattern: new RegExp(`\\b(?:both of us|we(?: will|'ll)? both|together,? we)\\b[^,]{0,20}?\\b${VERB}`, "i") },
  { who: "client", pattern: new RegExp(`\\b(?:i|we)(?:'ll| will| can| shall| need to| have to| must| am going to| are going to|'re going to)\\s+(?:(?:also|personally)\\s+)?${VERB}`, "i") },
  { who: "you", pattern: new RegExp(`\\byou(?:'ll)?(?:\\s+(?:will|need to|have to|should|must|can|to))*\\s+${VERB}|\\b(?:please|can you|could you|will you)\\s+(?:also\\s+)?${VERB}`, "i") },
];
const NOTES: Record<Supplier, string> = {
  client: "The request says the client will supply this.",
  you: "The request asks you to supply this.",
  both: "The request says both sides will supply this.",
};

const EXISTING = /\b(?:(?:i|we) (?:already )?(?:have|has|got)|already (?:have|has))\b/i;
const MIGRATE = /\b(?:migrate|move|transfer|import|copy over|bring over)\b/i;
const CUE = /\b(?:needs?|wants?|require[sd]?|would like|'d like|looking for|add|include[sd]?|including|with|should have|must have|show|display|feature|upload|use|also|plus)\b|\bcontent(?: needed)?\s*:/i;
const CUE_AFTER = /^\s*(?:(?:is|are)\s+)?(?:also\s+)?(?:needed|required)|^\s*(?:will|should|must|needs? to)\s+be\s+(?:included|added|migrated|moved|transferred)/i;
/** "Text will be provided by me." */
const BY = /^\s+(?:will be|is|are)\s+(?:provided|supplied|written|taken|prepared|sent)\s+by\s+(me|us|you)\b/i;
/** The client lacks it or will not supply it. That is not the same as not wanting it. */
const UNAVAILABLE = /\b(?:(?:don't|do not) have|haven't got|have no|(?:can't|cannot|won't|will not) (?:provide|supply|send|write|take)|(?:don't|do not) need to (?:provide|supply|send|write|take))\b/i;

function findInClause(clause: Clause): Candidate[] {
  const { text } = clause;
  const found = findMentions(text, [...TERMS, ...ASSETS]);
  return found.flatMap((mention, index): Candidate[] => {
    const lead = text.slice(0, mention.from);
    const after = text.slice(mention.to);
    if (isSomeoneElses(text, mention)) return [];

    const by = BY.exec(after);
    const stated = SUPPLIERS.map(s => ({ who: s.who, match: s.pattern.exec(lead) })).find(s => s.match);
    const who: Supplier | undefined = by ? (by[1]!.toLowerCase() === "you" ? "you" : "client") : stated?.who;
    const existing = EXISTING.exec(lead) ?? /\b(?:existing|current|old)\s+(?:\p{L}+\s+)?$/iu.exec(lead);
    const migrate = MIGRATE.exec(lead) ?? (/\b(?:migrated|moved|transferred|imported)\b/i.test(after) ? MIGRATE.exec(lead) ?? { index: mention.from } : null);
    const isAsset = ASSETS.some(a => a.key === mention.key);
    if (isAsset && !who && !existing && !migrate) return [];

    const unavailable = UNAVAILABLE.exec(lead);
    const refusal = unavailable ? undefined : refusalOf(text, mention);
    let doubt = doubtNear(clause, found, index) ?? refusal?.doubt ?? headingDoubt(clause);
    if (!doubt && unavailable) doubt = "Says it is not available or will not be supplied by someone.";
    if (!doubt && !refusal && !who && !existing && !migrate && !CUE.test(lead) && !CUE_AFTER.test(after)) doubt = "Mentioned, but not clearly requested.";

    // Quote from where the client starts saying who supplies it, or that it exists.
    const opening = unavailable?.index ?? stated?.match?.index ?? migrate?.index ?? existing?.index ?? mention.from;
    const note = refusal ? undefined
      : migrate ? "Existing content to be moved across."
      : who ? NOTES[who]
      : existing ? "Stated as already existing." : undefined;
    return [{
      start: clause.start + (refusal?.from ?? opening), end: clause.start + (refusal?.to ?? mention.to + (by?.[0].length ?? 0)),
      type: refusal ? "exclusion" : "requirement", key: mention.key, doubt, note, distinct: true,
    }];
  });
}

export const detectContent = (request: string): RequirementItem[] =>
  detect(request, "content", clauses => clauses.flatMap(findInClause));
