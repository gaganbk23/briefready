import type { RequirementItem } from "@/types/briefready";
import { aboutOthers, markConflicts, refused, uncertain } from "./context";
import { findMentions, headingDoubt, term, type Term } from "./mentions";
import { detect, type Candidate, type Clause } from "./shared";

/** "Phone number" and "tablet packaging" are not devices to support. */
const NOT_A_DEVICE = "(?! (?:numbers?|calls?|cases?|repairs?|accessor(?:y|ies)|covers?|shop|store|packaging|developers?|cleaning|and doors))";

export const TERMS: readonly Term[] = [
  term("responsive", "(?:mobile[- ])?responsive(?:ness)?(?: (?:web ?)?(?:design|layout|website|site))?|(?:adapts?|adjusts?) to (?:all |different )?screen sizes"),
  term("all devices", "(?:all|any|every|multiple|different) (?:devices?|screens?(?: sizes?)?|platforms?|browsers?)"),
  term("desktop", `desktops?(?: (?:computers?|browsers?|PCs?))?${NOT_A_DEVICE}`),
  term("laptop", `laptops?${NOT_A_DEVICE}`),
  term("mobile", `(?:mobile[- ](?:friendly|first)|mobile (?:phones?|devices?|app(?:lication)?s?|version|browsers?|users)|mobiles|smartphones?|cell ?phones?|phones?|mobile(?=\\s*(?:$|,|and\\b|or\\b)))${NOT_A_DEVICE}`),
  term("tablet", `tablets?${NOT_A_DEVICE}`),
  term("iphone", `iphones?${NOT_A_DEVICE}`),
  term("ipad", `ipads?${NOT_A_DEVICE}`),
  term("android", `android(?: (?:phones?|tablets?|devices?|app))?${NOT_A_DEVICE}`),
  term("ios", "iOS(?: (?:devices?|app))?"),
  term("chrome", "(?:google )?chrome"),
  term("safari", "safari(?! (?:tours?|park|lodge|trips?|packages?))"),
  term("firefox", "(?:mozilla )?firefox"),
  term("edge", "microsoft edge|edge(?= browser)|(?<=(?:chrome|firefox|safari)(?:,| and) )edge"),
  term("internet explorer", "internet explorer|IE ?11"),
  term("windows", `windows(?: (?:10|11|PCs?|computers?))?${NOT_A_DEVICE}`),
  term("macos", "mac ?os(?: ?x)?|macbooks?|macs"),
  term("linux", "linux"),
];

const CUE = /\b(?:work(?:s|ing)?|run(?:s|ning)?|support(?:s|ed)?|view(?:ed|able)?|open(?:s|ed)?|access(?:ed|ible)?|display(?:s|ed)?|look(?:s)?|load(?:s)?|optimi[sz]ed?|compatible|available|use(?:d|rs?)?|browse|make|need(?:s|ed)?|want|require[sd]?|must|should|on|for|build|create|design|develop|devices?|platforms?|browsers?)\b/i;
/** Selling or mending devices is the client's trade, not a target platform. */
const TRADE = /\b(?:sell(?:s|ing)?|repair(?:s|ing)?|buy(?:s|ing)?|stock(?:s|ing)?|rent(?:s|ing)?|manufactur\w+|fix(?:es|ing)?|clean(?:s|ing)?)\b/i;
const CONTACT = /\b(?:by|over|via|answer(?:s|ing)? the|call(?:s|ing)?)\s+(?:(?:a|the|my|our)\s+)?$/i;
const HABIT = /\b(?:customers|users|visitors|people|clients|students|they|we|i)\b[^,]*\b(?:use|uses|browse|browses|have|has|own|(?:are|is)\s+(?:(?:mostly|mainly|usually)\s+)?on)\b/i;
const DEMAND = /\b(?:need|needs|must|should|want|wants|require[sd]?|support|make|works? on)\b/i;

function findInClause(clause: Clause): Candidate[] {
  const { text } = clause;
  const mentions = findMentions(text, TERMS);
  // A short line that only lists devices: "Mobile and desktop."
  let rest = text;
  for (const m of [...mentions].reverse()) rest = rest.slice(0, m.from) + rest.slice(m.to);
  const bare = /^(?:[\s\-*•,&:/]|\b(?:and|also|plus|both|devices?|platforms?|only|not)\b)*$/i.test(rest);

  return mentions.flatMap((mention, index): Candidate[] => {
    const lead = text.slice(0, mention.from);
    const phrase = text.slice(mention.from, mention.to);
    if (aboutOthers(text, mention.from) || TRADE.test(lead) || CONTACT.test(lead)) return [];
    // "windows" in lower case is usually the glass kind.
    if (mention.key === "windows" && !phrase.startsWith("W")) return [];
    const refusal = refused(text, mention);
    if (!refusal && !bare && !CUE.test(rest) && !/responsive|friendly|first|app/i.test(phrase)) return [];

    let doubt = uncertain(clause, mentions, index) ?? refusal?.doubt ?? headingDoubt(clause);
    if (!doubt && !refusal) {
      if (mention.key === "all devices") doubt = "Does not say which devices or platforms.";
      else if (HABIT.test(lead) && !DEMAND.test(text)) doubt = "Describes how people browse, not a stated requirement.";
      else if (/\b(?:current|existing|old)\b/i.test(lead)) doubt = "Refers to something that already exists.";
      else if (/\bor\b/i.test(lead.slice(-8)) || /^\s+or\b/i.test(text.slice(mention.to))) doubt = "Offered as one of several options.";
    }
    return [{
      start: clause.start + (refusal?.from ?? mention.from), end: clause.start + (refusal?.to ?? mention.to),
      type: refusal ? "exclusion" : "requirement", key: mention.key, doubt, distinct: true,
    }];
  });
}

/** The key is not kept on the item, so compare what was quoted, without the refusal words. */
const named = (item: RequirementItem) => item.evidence[0].text.toLowerCase().match(/desktops?|laptops?|mobile|phones?|tablets?|android|ios|internet explorer/)?.[0].replace(/s$/, "");

export const detectDevices = (request: string): RequirementItem[] =>
  markConflicts(
    detect(request, "devices", clauses => clauses.flatMap(findInClause)),
    (a, b) => a.type !== b.type && !!named(a) && named(a) === named(b),
    "The request both asks for and rules out this device.",
  );
