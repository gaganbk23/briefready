import { prepareAnalysisInput, toOriginalSpan } from "../analysisInput";
import type { RequirementDetails, RequirementItem } from "@/types/briefready";
import { aboutOthers, markConflicts, uncertain } from "./context";
import { headingDoubt } from "./mentions";
import { detect, type Candidate, type Clause } from "./shared";
import { normalise, statements } from "./statements";

const NUMBER = "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|a|an)";
const FREQUENCY = new RegExp(`\\b(?:daily|weekly|fortnightly|monthly|quarterly|yearly|annually|every (?:${NUMBER} )?(?:day|week|month|year)s?|ongoing|regular(?:ly)?|as needed|whenever (?:needed|required))\\b`, "i");
const DURATION = new RegExp(`(?<!every )\\b${NUMBER}[- ](?:day|week|month|year)s?\\b`, "i");
const AFTER = /\b(?:after (?:the )?(?:delivery|launch|handover|go(?:ing)?[- ]?live)|after (?:we|it) (?:launch|go(?:es)? live)\w*|post[- ](?:launch|delivery))\b/i;

/** Specific topics come first; "general" covers maintenance as a whole. */
export const TOPICS: readonly [string, RegExp, "always" | "ongoing"][] = [
  ["backups", /\bback(?:ups?|ed up| up)\b/i, "always"],
  ["security", /\bsecurity (?:updates?|patch\w*)\b/i, "always"],
  ["domain", /\b(?:domain\b.*\brenew\w*|renew\w*\b.*\bdomain)\b/i, "always"],
  ["hosting", /\bhosting (?:maintenance|renewal)\b/i, "always"],
  ["bugs", /\b(?:bugs?|errors?)\b/i, "ongoing"],
  ["support", /\b(?:(?:technical|ongoing|post[- ]launch) support|support contract)\b/i, "always"],
  ["support", /\b(?:free support|(?:provide|offer|include)\w* (?:\w+ )?support|support (?:for|after|whenever|when))\b/i, "ongoing"],
  ["monitoring", /\bmonitor\w*/i, "ongoing"],
  ["updates", /\bupdat\w+/i, "ongoing"],
  ["general", /\bmaintenance\b(?! (?:request|page|mode|form|compan|business))|\bmaintain (?:the|our|this) (?:web)?(?:site|app)/i, "always"],
];
const EXCLUDED = /\b(?:no (?:ongoing |further |post[- ]launch )?(?:maintenance|support|backups?|updates?|monitoring)|no need (?:for|to)|(?:do|does|will)(?: not|n't) (?:need|require|want|include|provide)|won't (?:need|require)|not (?:be )?(?:required|needed|included|necessary|part of)|without (?:any )?(?:maintenance|support))\b/i;
const CLIENT = /\b(?:(?:we|i)(?:'ll| will| can| shall)? (?:manage|handle|do|take care of|look after|update|maintain|renew|back up)|(?:handled|managed|done|taken care of|maintained|renewed) by (?:us\b|our\b)|our (?:\w+ )?team (?:will )?(?:handles?|manages?))/i;
const PROVIDER = /\b(?:you|the developer|the freelancer)\b/i;

function findInClause(clause: Clause, record: (start: number, end: number, topic: string, details: RequirementDetails) => void): Candidate[] {
  return statements(clause).flatMap(({ text, start, end }): Candidate[] => {
    const ongoing = AFTER.test(text) || FREQUENCY.test(text) || DURATION.test(text);
    const excluded = EXCLUDED.test(text), client = CLIENT.test(text);
    const topic = TOPICS.find(([, p, when]) => p.test(text) && (when === "always" || ongoing || excluded || client))?.[0];
    // Work due before delivery is part of acceptance, not maintenance.
    if (!topic || aboutOthers(text, text.length) || (/\bbefore (?:the )?(?:final )?(?:delivery|launch|handover)\b/i.test(text) && !AFTER.test(text))) return [];

    const frequency = FREQUENCY.exec(text)?.[0], duration = DURATION.exec(text)?.[0];
    const vague = /\b(?:whenever|as needed|when needed|from time to time|some (?:support|maintenance))\b/i.test(text);
    const doubt = uncertain(clause, [{ key: topic, from: 0, to: clause.text.length }], 0) ?? headingDoubt(clause)
      ?? (vague ? "No specific maintenance commitment is stated." : undefined);
    record(start, end, topic, { duration, frequency, party: client ? "client" : PROVIDER.test(text) ? "provider" : undefined });
    return [{
      start, end, type: excluded || client ? "exclusion" : "requirement", key: normalise(text), doubt, distinct: true,
      note: client ? "Handled by the client, so not a developer service." : undefined,
    }];
  });
}

export function detectMaintenance(request: string): RequirementItem[] {
  const input = prepareAnalysisInput(request);
  const facts = new Map<string, { topic: string; details: RequirementDetails }>();
  const items = detect(request, "maintenance", clauses => clauses.flatMap(clause => findInClause(clause, (from, to, topic, details) => {
    const span = toOriginalSpan(input, from, to);
    facts.set(`maintenance-${span.start}-${span.end}`, { topic, details });
  }))).map(item => ({ ...item, details: facts.get(item.id)?.details }));

  return markConflicts(items, (a, b) => {
    const x = facts.get(a.id), y = facts.get(b.id);
    if (!x || !y) return false;
    if (a.type !== b.type) return x.topic === y.topic || (a.type === "exclusion" ? x : y).topic === "general";
    const differs = (p?: string, q?: string) => !!p && !!q && normalise(p) !== normalise(q);
    return x.topic === y.topic && (differs(x.details.duration, y.details.duration) || differs(x.details.frequency, y.details.frequency));
  }, "Conflicting maintenance statements: confirm which applies.");
}
