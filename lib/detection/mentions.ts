import { doubtAbout, NEGATION, type Clause } from "./shared";

/** Context rules shared by the Pages/features and Content detectors. */
export interface Term { readonly key: string; readonly pattern: RegExp }
export interface Mention { readonly key: string; readonly from: number; readonly to: number }

export const term = (key: string, source: string): Term =>
  ({ key, pattern: new RegExp(`(?<![\\p{L}\\p{N}-])(?:${source})(?![\\p{L}\\p{N}-])`, "giu") });

/** Every term found in the clause, in order. Where two overlap, the earlier and longer one wins. */
export function findMentions(text: string, terms: readonly Term[]): Mention[] {
  const all = terms.flatMap(({ key, pattern }) =>
    [...text.matchAll(pattern)].map(m => ({ key, from: m.index, to: m.index + m[0].length })));
  const kept: Mention[] = [];
  for (const mention of all.sort((a, b) => a.from - b.from || b.to - a.to)) {
    if (mention.from >= (kept[kept.length - 1]?.to ?? 0)) kept.push(mention);
  }
  return kept;
}

const NEGATOR = /(?<![\p{L}])(?:(?:don't|do not) think (?:we|i) (?:need|want)|no longer (?:needs?|wants?)|no need (?:for|to (?:add|include))|(?:don't|do not|doesn't|does not|won't|will not|shouldn't|should not|must not|can't|cannot)(?:\s+(?:want|need|require|include|add|have|use)s?)?(?:\s+to\s+(?:have|include|add))?|no(?!\s+(?:only|doubt))|not(?!\s+(?:only|just|sure|certain|decided))|without|never|exclude|excluding|skip|remove|leave out)(?![\p{L}])/giu;
/** Words after a refusal that start a new, positive request. */
const RESET = /\b(?:just|only|need|needs|want|wants|include|add|we|i)\b|,\s*(?:with|also)\b/i;
/** "A blog is not needed." */
const REFUSED_AFTER = /^\s*(?:(?:is|are)\s+not|isn't|aren't|not)\s+(?:needed|required|necessary|wanted)/i;

export interface Refusal { readonly from: number; readonly to: number; readonly doubt?: string }

/** Where a refusal covering this mention starts and ends, if there is one. */
export function refusalOf(text: string, mention: Mention): Refusal | undefined {
  const after = REFUSED_AFTER.exec(text.slice(mention.to));
  // Keep the scope the client gave: "No blog for the first version".
  const scope = (end: number) => end + (/^\s+(?:(?:for|in) (?:the |this )?(?:first|initial|this) (?:version|phase|release)|for now)\b/i.exec(text.slice(end))?.[0].length ?? 0);
  if (after) return { from: mention.from, to: scope(mention.to + after[0].length) };

  const lead = text.slice(0, mention.from);
  const negator = [...lead.matchAll(NEGATOR)].pop();
  if (!negator) return;
  const between = lead.slice(negator.index + negator[0].length);
  if (RESET.test(between)) return;
  // "Don't forget the blog" is not a refusal, but too indirect to confirm.
  const doubt = /\b(?:forget|lose|miss|remove|without)\b/i.test(between) ? "Double negative: check what the client means." : undefined;
  // "We don't want visitors to have to log in" refuses the obligation, not necessarily the feature.
  const forced = /\b(?:to have to|be forced|required to)\b/i.test(between) ? "May refuse only making it compulsory." : undefined;
  return { from: negator.index, to: scope(mention.to), doubt: doubt ?? forced };
}

/** A competitor's or another site's feature is not a request. */
export function isSomeoneElses(text: string, mention: Mention): boolean {
  const lead = text.slice(0, mention.from);
  const other = [...lead.matchAll(/\b(?:competitors?|their|other (?:websites?|sites?|companies|businesses)|another (?:website|site|company|business))\b/gi)].pop();
  return other !== undefined && !/\b(?:(?:i|we)\b[^,]{0,20}\b(?:need|want|would like)|add|include)\b/i.test(lead.slice(other.index));
}

const SEPARATOR = /,|\s+(?:and|or|&|plus)\s+/gi;

/** Tentative wording near this mention only, so "a form and maybe a blog" doubts just the blog. */
export function doubtNear(clause: Clause, mentions: readonly Mention[], index: number): string | undefined {
  const { text } = clause;
  const mention = mentions[index]!;
  const separators = [...text.matchAll(SEPARATOR)];
  const before = separators.filter(s => s.index + s[0].length <= mention.from).pop();
  const following = separators.filter(s => s.index >= mention.to);
  const next = following[0];
  let end = next?.index ?? text.length;
  // ", maybe later" has no item of its own, so it belongs to this one.
  if (next) {
    const nextEnd = following[1]?.index ?? text.length;
    if (!mentions.some(m => m.from >= next.index && m.from < nextEnd)) end = nextEnd;
  }
  const opening = text.slice(0, mentions[0]!.from);
  const own = text.slice(before ? before.index : mentions[0]!.from, end);
  const doubt = doubtAbout(clause, `${opening} ${own}`);
  if (doubt) return doubt;
  if (/\bphase (?:2|two)\b/i.test(own)) return "Planned for a later phase.";
  return undefined;
}

/** A bullet under a heading such as "We don't need:" or "We have:". */
export const headingDoubt = ({ heading }: Clause): string | undefined =>
  heading && (NEGATION.test(heading) || !/need|want|require|include|pages|features|content|looking for|please/i.test(heading))
    ? "Listed under a heading that does not clearly request it." : undefined;
