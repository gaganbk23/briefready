import type { RequirementItem } from "@/types/briefready";
import { aboutOthers, markConflicts, uncertain } from "./context";
import { headingDoubt } from "./mentions";
import { detect, type Candidate, type Clause } from "./shared";
import { normalise, statements } from "./statements";

/** Wording that states a condition for acceptance, not merely something to produce. */
const CUES: readonly RegExp[] = [
  /\b(?:accept(?:ed|ance)?|approv(?:e|ed|al)|sign(?:ed)?[- ]off)\b/i,
  /\b(?:considered|counts? as) (?:complete|completed|finished|done)\b|\b(?:complete|finished|done) (?:only )?(?:when|once|after)\b/i,
  /\b(?:must|should|has to|have to|needs? to) (?:be )?(?:fully |thoroughly |successfully )?(?:tested|completed|finished|demonstrated|work(?:ing)?|function|send|load|pass)\b/i,
  /\bmust be able to\b|\bdemonstrat\w+\b|\ball tests (?:must )?pass/i,
  /\b(?:make sure|ensure)\b.*\b(?:works?|working|sends?|loads?|passes|perfect|tested)\b/i,
  /\bno (?:broken links?|bugs|errors)\b/i,
  /\b(?:test\w*|fix\w*|check\w*|complet\w+|review\w*)\b.*\bbefore (?:the )?(?:final )?(?:delivery|launch|handover|hand[- ]over)\b/i,
  /\b(?:everything|it|website|site|app)\b.*\b(?:perfect|properly|flawless\w*)\b|\bhigh[- ]quality\b/i,
];
const SUBJECTIVE = /\b(?:perfect\w*|properly|high[- ]quality|good quality|polished|flawless\w*|smooth(?:ly)?)\b/i;
const AFTER_LAUNCH = /\bafter (?:the )?(?:delivery|launch|handover|go[- ]?live)\b|\bpost[- ]launch\b/i;
const REFUSED = /\b(?:(?:do not|don't|does not|doesn't|no) (?:need|require)\w*\b.*\b(?:test\w*|approv\w+|review|sign[- ]off)|no (?:testing|approval|review|sign[- ]off)\b|(?:testing|approval|review|sign[- ]off)\b.*\bnot (?:required|needed|necessary)|(?:need|does)(?: not|n't)(?: need to)? be (?:tested|approved|reviewed))/i;

function findInClause(clause: Clause): Candidate[] {
  return statements(clause).flatMap(({ text, start, end }): Candidate[] => {
    const refused = REFUSED.test(text);
    if (!refused && !CUES.some(cue => cue.test(text))) return [];
    if (aboutOthers(text, text.length) || (AFTER_LAUNCH.test(text) && /\b(?:bugs?|support|maintenance)\b/i.test(text))) return [];
    const doubt = uncertain(clause, [{ key: "done", from: 0, to: clause.text.length }], 0) ?? headingDoubt(clause)
      ?? (SUBJECTIVE.test(text) ? "Subjective wording: no checkable acceptance condition." : undefined);
    return [{ start, end, type: refused ? "exclusion" : "requirement", key: normalise(text), doubt, distinct: true }];
  });
}

const GATE = /\b(?:accept|approv|sign(?:ed|s)?[- ]off)/i;
const TOPICS = [/\btest/i, /\b(?:approv|sign[- ]off)/i, /\breview/i];

function clash(a: RequirementItem, b: RequirementItem): boolean {
  const x = a.evidence[0].text, y = b.evidence[0].text;
  if (a.type !== b.type) return TOPICS.some(t => t.test(x) && t.test(y));
  // Two different acceptance gates, one of them claiming to be the only one.
  return a.type === "requirement" && GATE.test(x) && GATE.test(y) && /\bonly\b/i.test(`${x} ${y}`);
}

export const detectDefinitionOfDone = (request: string): RequirementItem[] =>
  markConflicts(detect(request, "definition_of_done", clauses => clauses.flatMap(findInClause)),
    clash, "Conflicting acceptance conditions: confirm which applies.");
