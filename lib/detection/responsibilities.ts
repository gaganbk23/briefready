import { prepareAnalysisInput, toOriginalSpan } from "../analysisInput";
import type { RequirementDetails, RequirementItem } from "@/types/briefready";
import { aboutOthers, markConflicts, uncertain } from "./context";
import { headingDoubt } from "./mentions";
import { detect, trimEnd, type Candidate, type Clause } from "./shared";

type Party = RequirementDetails["party"];

const THIRD = "(?:photographer|videographer|copywriter|translator|printer|vendor|supplier|hosting (?:company|provider)|(?:marketing|advertising|branding) agency|third[- ]party(?: \\p{L}+)?|IT (?:guy|company|consultant)|developer)";
const PARTIES: readonly [Party, string][] = [
  ["shared", "both of us|we both|you and (?:I|we)|we and you|together,? we"],
  ["client", "(?:the )?client(?:'s team)?|(?:my|our) team and I|(?:our|my) (?:(?:in-house|own|internal|marketing|IT) )?(?:team|staff)|I|we"],
  ["provider", "(?:the )?(?:developer|freelancer|designer|service provider)|your team|you"],
  ["third_party", `(?:(?:our|my|a|an|the) )${THIRD}`],
  [undefined, "someone|somebody|they|he|she"],
];
const MODAL = "(?:'ll|'m|'re|will|shall|must|should|can|could|may|might|would|am|are|is|going|need(?:s)?|ha(?:ve|s)|agree(?:s)?|to|be|responsible for|in charge of|take(?:s)? care of|won't|can't|cannot|don't|do|does|doesn't|not|no longer|also|only|both|personally|then|maybe|possibly|probably)";
const VERB = "(?:provid|supply|supplies|supplied|send|sent|shar|giv|writ|prepar|tak|shoot|creat|arrang|upload|add|sourc|handl|manag|sort(?:ing)? out|look(?:ing)? after|purchas|buy|register|renew|configur|set(?:ting)? up|host|test|review|approv|sign(?:ing)? off|deploy|publish|launch|maintain|updat|pay(?:ing)? for|organi[sz]|enter|install|migrat)(?:e|es|ing|ed|s|y)?";

/** "<party> <will / is responsible for …> <verb or noun>". */
const ASSIGNMENT = new RegExp(`(?<![\\p{L}-])(${PARTIES.map(p => p[1]).join("|")})((?:\\s*(?:'ll|'m|'re)|\\s+${MODAL})+)\\s+(?=(?:(?:${VERB})(?![\\p{L}])|(?<=(?:responsible for|in charge of|care of)\\s+)))`, "giu");
/** "We need you to arrange hosting." */
const REQUEST = new RegExp(`\\b(?:(?:i|we) (?:need|want|expect|would like)|(?:i|we)'d like)\\s+(you|the developer|the freelancer)\\s+to\\s+(?=(?:${VERB})\\b)`, "giu");
const PLEASE = new RegExp(`^\\s*(?:(?:and|also|so|actually),?\\s+)?(please|(?:can|could|would|will) you(?: please)?)\\s+(?=(?:${VERB})\\b)`, "giu");
/** "Ravi will handle testing." Case matters here: only a capitalised name counts. */
const NAMED = /(?<=^\s*|,\s*|\band\s+)(?!(?:I|We|You|He|She|It|They|This|That|The|Our|My|Your|Someone|Somebody|Nobody|Everyone|Customers?|Users?|Visitors?|People|Students?|Members?|Website|Site|App|Page|Hosting|Domain|Content|Photos|Images|Logo|Text|Testing|Delivery|Launch|Work|Project|Payments?|Orders?|Developer|Designer|Freelancer|Client|Both|Each|All|Actually|Also|Maybe|Please|Everything|Who|What)\b)([A-Z][a-z]+)\s+(?:will|must|should|is going to|is responsible for)(?:\s+not)?\s+(?=(?:handl|provid|suppl|test|review|approv|manag|arrang|configur|host|deploy|send|writ|upload|buy|register|renew|take)\w*)/g;
/** A task with no one named. */
const UNOWNED = new RegExp(`(?:^|(?<=,\\s))[^,]*?\\b(?:(?:needs?|has|have) to be|(?:will|must|should) be)\\s+(?:${VERB})\\b(?:[^,]*?\\bby\\s+([^,]+))?`, "giu");

export const OBJECTS: readonly [string, RegExp][] = [
  ["domain", /\b(?:domain|DNS)\b/i], ["hosting", /\b(?:hosting|server)\b/i],
  ["photos", /\b(?:photos?|photographs?|images?|pictures?)\b/i], ["videos", /\bvideos?\b/i], ["logo", /\blogos?\b/i],
  ["products", /\bproducts?\b(?!\s+(?:photo|image|picture|description))/i],
  ["content", /\b(?:content|text|copy|descriptions?|wording|information|details)\b/i],
  ["access", /\b(?:access|credentials?|passwords?|log-?ins?|accounts?)\b/i],
  ["design", /\bdesigns?\b/i], ["website", /\b(?:website|site|app|pages?|project|work)\b/i],
  ["brand material", /\b(?:brand\w*|assets?|materials?|files?)\b/i], ["payments", /\bpayment\w*\b/i],
];
export const ACTIONS: readonly [string, RegExp][] = [
  ["renew", /\brenew\w*/i], ["configure", /\b(?:configur\w*|set(?:ting)? up|install\w*)/i],
  ["test", /\btest\w*/i], ["approve", /\b(?:approv\w*|sign(?:ing)? off)/i], ["review", /\breview\w*/i],
  ["deploy", /\b(?:deploy\w*|publish\w*|launch\w*)/i], ["upload", /\b(?:upload\w*|add(?:ing|s)?|enter\w*|migrat\w*)\b/i],
  ["obtain", /\b(?:provid\w*|suppl\w*|send\w*|sent|shar\w*|giv\w*|writ\w*|prepar\w*|tak(?:e|es|ing)(?! care)|shoot\w*|creat\w*|arrang\w*|sourc\w*|purchas\w*|buy\w*|register\w*|pay(?:ing)? for)\b/i],
  ["manage", /\b(?:handl\w*|manag\w*|look\w* after|take\w* care|sort\w* out|organi[sz]\w*|responsible|in charge|maintain\w*|host\w*|updat\w*)/i],
];
/** "testing", "approval" and the like need no other object. */
const SELF_CONTAINED = new Set(["test", "approve", "deploy"]);
const names = <T extends string>(list: readonly (readonly [T, RegExp])[], text: string): T[] => list.filter(([, p]) => p.test(text)).map(([n]) => n);

interface Facts extends RequirementDetails { readonly actions: readonly string[]; readonly objects: readonly string[] }
interface Hit { from: number; body: number; party: Party; lead: string; unowned?: boolean }

function hitsIn(text: string): Hit[] {
  const hits: Hit[] = [];
  const partyOf = (word: string): Party => PARTIES.find(([, p]) => new RegExp(`^(?:${p})$`, "iu").test(word))?.[0];
  for (const m of text.matchAll(ASSIGNMENT)) {
    const both = /\bboth\b/i.test(m[2]!);
    hits.push({ from: m.index, body: m.index + m[0].length, party: both ? "shared" : partyOf(m[1]!), lead: m[0] });
  }
  for (const pattern of [REQUEST, PLEASE]) {
    for (const m of text.matchAll(pattern)) {
      const from = m.index + m[0].indexOf(m[1]!);
      // The request wraps any "you to …" found inside it.
      hits.push({ from: pattern === PLEASE ? from : m.index, body: m.index + m[0].length, party: "provider", lead: m[0] });
    }
  }
  for (const m of text.matchAll(NAMED)) {
    if (!hits.some(h => h.from <= m.index && m.index < h.body)) hits.push({ from: m.index, body: m.index + m[0].length, party: "third_party", lead: m[0] });
  }
  if (hits.length === 0) {
    for (const m of text.matchAll(UNOWNED)) {
      const by = m[1]?.trim().replace(/[.!?]$/, "");
      const party = !by ? undefined : /^(?:me|us|(?:the )?client|our team)$/i.test(by) ? "client"
        : /^(?:you|the (?:developer|freelancer|designer))$/i.test(by) ? "provider" : new RegExp(`${THIRD}`, "iu").test(by) ? "third_party" : undefined;
      hits.push({ from: m.index + m[0].search(/\S/), body: m.index, party, lead: "", unowned: true });
    }
  }
  return hits.sort((a, b) => a.from - b.from);
}

function findInClause(clause: Clause, previous: { objects: readonly string[] }, record: (from: number, to: number, facts: Facts) => void): Candidate[] {
  const { text } = clause;
  const hits = hitsIn(text);
  return hits.flatMap((hit, i): Candidate[] => {
    if (aboutOthers(text, hit.from)) return [];
    const stop = hits[i + 1]?.from ?? text.length;
    const end = trimEnd(text, hit.from, hit.from + text.slice(hit.from, stop).replace(/[\s,]+(?:and|while|whereas|so)?\s*$/i, "").length);
    const statement = text.slice(hit.from, end);
    const body = text.slice(hit.body, end);
    // A service the client's business sells is not a project task.
    if (/\b(?:to|for) (?:our |their )?(?:customers|clients)\b|\b(?:services?|solutions)\b/i.test(body)) return [];

    const matched = names(ACTIONS, `${hit.lead} ${body}`);
    // "Handle testing" and "responsible for renewal" are about the specific action.
    const actions = matched.length > 1 ? matched.filter(a => a !== "manage") : matched;
    let objects: string[] = names(OBJECTS, body);
    const pronoun = objects.length === 0 && /\b(?:them|it|those|these|that)\b/i.test(body) && previous.objects.length === 1;
    if (pronoun) objects = [...previous.objects];
    if (actions.length === 0 || (objects.length === 0 && !actions.some(a => SELF_CONTAINED.has(a)) && !/\beverything\b/i.test(body))) return [];
    // Asking for the deliverable itself ("please create a website") is not an ownership statement.
    if (/^(?:please|can|could|would|will)\b/i.test(hit.lead.trim()) && actions.every(a => a === "obtain") && objects.every(o => o === "website" || o === "design" || o === "logo")) return [];
    previous.objects = objects;

    const party: Party = hit.party && /\btogether\b|\bboth of us\b/i.test(statement) ? "shared" : hit.party;
    const negated = /\b(?:won't|can't|cannot|not|don't|doesn't|no longer|never)\b(?!\s+(?:only|just|sure))/i.test(hit.unowned ? statement : hit.lead);
    const softened = text.replace(/\blater\b/gi, "     ");
    let doubt = uncertain({ ...clause, text: softened }, [{ key: "task", from: hit.from, to: end }], 0) ?? headingDoubt(clause);
    if (!doubt && /\b(?:could|may|might|would)\b/i.test(hit.lead) && !/would like/i.test(hit.lead)) doubt = "The wording is tentative.";
    if (!doubt && /^\s*(?:can|could|would|will) (?:you|the developer)\b/i.test(text)) doubt = "Asked, not yet agreed.";
    if (!doubt && !party) doubt = "Does not clearly say who is responsible.";

    record(clause.start + hit.from, clause.start + end, { party, task: (hit.unowned ? statement : body).trim(), actions, objects });
    return [{
      start: clause.start + hit.from, end: clause.start + end, type: negated ? "exclusion" : "requirement",
      key: `${party}:${actions.join("+")}:${objects.join("+") || body.toLowerCase()}`, doubt, distinct: true,
      note: [party === "third_party" ? "Assigned to a named third party." : "", pronoun ? "The task object is taken from the previous statement." : ""]
        .filter(Boolean).join(" ") || undefined,
    }];
  });
}

export function detectResponsibilities(request: string): RequirementItem[] {
  const input = prepareAnalysisInput(request);
  const facts = new Map<string, Facts>();
  const previous = { objects: [] as readonly string[] };
  const items = detect(request, "responsibilities", clauses => clauses.flatMap(clause =>
    findInClause(clause, previous, (from, to, found) => {
      const span = toOriginalSpan(input, from, to);
      facts.set(`responsibilities-${span.start}-${span.end}`, found);
    })));

  const clashes = (a: RequirementItem, b: RequirementItem): boolean => {
    const x = facts.get(a.id), y = facts.get(b.id);
    if (!x?.party || !y?.party || (a.type === "exclusion" && b.type === "exclusion")) return false;
    const sameObject = x.objects.length + y.objects.length === 0 || x.objects.some(o => y.objects.includes(o));
    const sameAction = x.actions.some(act => y.actions.includes(act)) || x.actions.includes("manage") || y.actions.includes("manage");
    if (!sameObject || !sameAction) return false;
    // Two owners, or one owner both taking and refusing the task.
    return a.type === b.type ? x.party !== y.party : x.party === y.party;
  };
  const detailed = items.map(item => {
    const found = facts.get(item.id);
    return { ...item, details: found && { party: found.party, task: found.task } };
  });
  return markConflicts(detailed, clashes, "Conflicting assignment of the same task: confirm who is responsible.");
}
