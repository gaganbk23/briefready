import type { RequirementItem } from "@/types/briefready";
import { detect, type Candidate, type Clause } from "./shared";
import { doubtNear, findMentions, headingDoubt, isSomeoneElses, refusalOf, term, type Mention } from "./mentions";

const PAGE_NAME = "home|about(?: us)?|contact(?: us)?|services?|gallery|pricing|price|menu|faq|blog|products?|shop|portfolio|testimonials?|team|careers|booking|checkout|log-?in|sign-?up|registration";
/** In "home, about and contact pages" each name is a page. */
const SHARED_SUFFIX = `(?=(?:(?:\\s*,\\s*|\\s+and\\s+|\\s*&\\s*)(?:and\\s+)?(?:${PAGE_NAME}))+\\s+pages\\b)`;

const ACTOR = "(?:customers|users|people|clients|patients|visitors|guests|members) (?:(?:(?:should|must|will|to) )?be able to |to |can )?";

export const TERMS = [
  term("home page", `home ?pages?|home (?:page )?section|home${SHARED_SUFFIX}`),
  ...PAGE_NAME.split("|").slice(1).map(name => term(`${name.replace(/[-?]|\(.*\)/g, "")} page`, `(?:${name})(?:\\s+(?:page|section)s?|${SHARED_SUFFIX})`)),
  // Other named pages, such as "admissions page".
  term("named page", "(?!(?:a|an|the|one|this|that|each|every|first|same|single|per|next|new|our|my|your|their|web|landing|facebook|instagram|google|separate|of|on|to|no)\\b)\\p{L}+ pages?"),
  term("contact form", "contact forms?"),
  term("enquiry form", "(?:enquiry|inquiry) forms?"),
  term("booking form", "booking forms?"),
  term("search", "(?:site )?search(?: (?:bar|box|function|functionality|feature|option))|site search|search functionality|ability to search|" + ACTOR + "search(?: (?:products|services|listings))?"),
  term("registration", "(?:user |member |customer )?(?:registration|sign[- ]?up)(?: (?:form|system|functionality|feature))?|user accounts?|create (?:an )?accounts?"),
  term("login", "(?:(?:user|member|customer|admin) )?(?:log[- ]?in|sign[- ]?in)(?: (?:system|functionality|feature|option))?"),
  term("online payments", "(?:online )?payments?(?: (?:gateway|system|functionality|processing|options?))|online payments?|accept (?:online )?payments(?: online)?|pay(?:ing)? online"),
  term("shopping cart", "(?:shopping )?(?:cart|basket)|checkout"),
  term("booking", "(?:online )?(?:appointment )?booking (?:system|functionality|feature|calendar)|online bookings?|appointment (?:booking|scheduling)|" + ACTOR + "book(?: (?:appointments?|tables?|rooms?|online))?"),
  term("ordering", "(?:online )?ordering(?: (?:system|functionality|feature))?|online orders?|" + ACTOR + "order(?: (?:online|cakes|food))?"),
  term("blog", "blog(?! (?:posts?|articles?|content))"),
  term("image gallery", "(?:image|photo|picture) (?:gallery|galleries)"),
  term("gallery", "gallery|galleries"),
  term("navigation menu", "(?:navigation|drop-?down) (?:menus?|bar)|navbar"),
  term("dashboard", "(?:(?:customer|user|admin|member) )?dashboards?|admin panel"),
  term("live chat", "live chat|chat ?bot"),
  term("newsletter signup", "newsletter (?:sign-?up|subscription)(?: form)?"),
  term("map", "(?:google )?maps?"),
];

const CUE = /\b(?:needs?|wants?|require[sd]?|would like|'d like|looking for|add|include[sd]?|including|with|should|must|will need|create|build|make|design|develop|set up|implement|integrate|offer|allow|let|enable|also|plus)\b|\b(?:pages?|features?)(?: needed)?\s*:/i;
/** After the item: "... is needed", "... should be included". */
const CUE_AFTER = /^\s*(?:(?:is|are)\s+)?(?:also\s+)?(?:needed|required|a must)|^\s*(?:should|must|needs? to|has to)\s+be\s+(?:included|added)/i;
/** The client describing what is already there. */
const HAVE = /\b(?:i|we) (?:currently |already )?(?:have|has|got)\b|\balready (?:have|has)\b/i;
/** Followed by these, the term only describes something else. */
const OTHER_THING = /^\s+(?:posts?|articles?|content|details|credentials|information|fees?|terms|developer|designer)\b/i;
/** "increase online bookings" is a goal, not a feature. */
const METRIC = /\b(?:increase|boost|grow|more|reduce|improve)\s+(?:\p{L}+\s+)?$/iu;

/** A line that is nothing but items: "- Contact form" or "Home page, gallery". */
function isBareList(text: string, mentions: readonly Mention[]): boolean {
  let rest = text;
  for (const m of [...mentions].reverse()) rest = rest.slice(0, m.from) + rest.slice(m.to);
  return /^(?:[\s\-*•,&:.\d)]|\b(?:a|an|and|also|plus)\b)*$/i.test(rest);
}

function findInClause(clause: Clause): Candidate[] {
  const { text } = clause;
  const mentions = findMentions(text, TERMS);
  return mentions.flatMap((mention, index): Candidate[] => {
    const lead = text.slice(0, mention.from);
    const after = text.slice(mention.to);
    const phrase = text.slice(mention.from, mention.to).toLowerCase();
    if (OTHER_THING.test(after) || METRIC.test(lead) || isSomeoneElses(text, mention)) return [];

    const key = mention.key === "named page" ? phrase.replace(/s$/, "") : mention.key;
    const refusal = refusalOf(text, mention);
    if (!refusal && HAVE.test(lead)) return [];

    let doubt = doubtNear(clause, mentions, index) ?? refusal?.doubt ?? headingDoubt(clause);
    if (!doubt && !refusal) {
      const asked = CUE.test(lead) || /\b(?:should|must)\b/.test(phrase) || CUE_AFTER.test(after) || isBareList(text, mentions);
      if (!asked) doubt = "Mentioned, but not clearly requested.";
      else if (/\b(?:existing|current|old)\s+(?:\p{L}+\s+)?$/iu.test(lead)) doubt = "Refers to something that already exists.";
      else if (/\bor\b/i.test(lead.slice(-8)) || /^\s+or\b/i.test(after)) doubt = "Offered as one of several options.";
      else if (mention.key === "gallery") doubt = "Could mean a gallery feature or the pictures for it.";
    }
    return [{
      start: clause.start + (refusal?.from ?? mention.from), end: clause.start + (refusal?.to ?? mention.to),
      type: refusal ? "exclusion" : "requirement", key, doubt, distinct: true,
    }];
  });
}

export const detectPagesAndFeatures = (request: string): RequirementItem[] =>
  detect(request, "pages_features", clauses => clauses.flatMap(findInClause));
