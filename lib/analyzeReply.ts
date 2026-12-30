import { isExactQuote } from "./analysisResult";
import { prepareAnalysisInput, toOriginalSpan } from "./analysisInput";
import { vagueCandidates } from "./classification";
import { detectRequirements } from "./detection";
import { NEGATION, splitClauses } from "./detection/shared";
import { parseNumberedAnswers } from "./parseAnswers";
import { generateProjectBrief } from "./projectBrief";
import { agreement, sameSubject } from "./replyCompare";
import type {
  AnalysisResult, ClientReply, FrozenQuestionList, ParsedReplyResult, ReplyAnalysisResult, ReplyConflict, ReplyEvidence,
  ReplyRequirement, RequirementItem, UnclassifiedText,
} from "../types/briefready";

interface Sentence { start: number; end: number; question: boolean; quoted: boolean; text: string }

/**
 * A copy of the reply, the same length, with everything already read as an answer blanked out.
 * Invalid and unrecognized items are not answers: only their code is blanked, so any other words stay.
 */
function readable(text: string, parsed: ParsedReplyResult): string {
  const chars = text.split("");
  const blank = (from: number, to: number) => { for (let i = from; i < to; i++) if (chars[i] !== "\r") chars[i] = "\n"; };
  for (const a of [...parsed.validAnswers, ...parsed.ambiguousAnswers, ...parsed.duplicateAnswers]) blank(a.start, a.end);
  for (const a of [...parsed.invalidAnswers, ...parsed.unrecognizedCodes]) blank(a.start, a.start + a.answerCode.length);
  // Quoted email lines are not the client's new words.
  for (const line of text.matchAll(/^[ \t]*>[^\r\n]*/gm)) blank(line.index, line.index + line[0].length);
  return chars.join("");
}

/** Sentences of what is left, in reply positions, with their closing punctuation. */
function sentences(reply: string, masked: string): Sentence[] {
  const input = prepareAnalysisInput(masked);
  return splitClauses(input.text).flatMap((clause): Sentence[] => {
    const lead = /^[\s,;.!?:|/&+)\]\-–—]*/.exec(clause.text)![0].length;
    const tail = /^[.!?]*/.exec(input.text.slice(clause.start + clause.text.length))![0];
    const body = clause.text.slice(lead).trimEnd();
    if (!/[\p{L}\p{N}\p{S}]/u.test(body)) return [];
    const from = clause.start + lead;
    const to = from + body.length + (body.length === clause.text.length - lead ? tail.length : 0);
    const { start, end } = toOriginalSpan(input, from, to);
    return [{ start, end, text: reply.slice(start, end), question: tail.includes("?") || body.endsWith("?"), quoted: false }];
  });
}

const blankFiller = (text: string) => text.replace(/(?<!\bfor )\b(?:now|actually)\b/gi, word => " ".repeat(word.length));

/** Runs the request detectors, unchanged, over the reply's remaining words. */
function detected(masked: string): RequirementItem[] {
  // "I will now provide" must read like "I will provide". Same length, so positions still hold.
  const plain = blankFiller(masked);
  const found = detectRequirements(plain);
  const all = [...found, ...vagueCandidates(plain, found)];
  // "3 months of support" is a maintenance period, not a delivery date.
  const support = all.filter(i => i.decisionId === "maintenance").flatMap(i => i.evidence);
  return all.filter(i => i.decisionId !== "deadline" || !i.evidence.every(q => support.some(s => q.start >= s.start && q.end <= s.end)));
}

const REAFFIRM = /\b(?:remains?|keep|kept|still|stays?|unchanged|as (?:before|planned|discussed|agreed)|confirm(?:ed|ing)?)\b/i;
const WEAK_DOUBT = /^(?:Mentioned, but not (?:clearly requested|directly asked for)\.|The words around it may change its meaning\.)$/;

type Bucket = "newRequirements" | "changes" | "reaffirmed" | "newExclusions" | "uncertain" | "conflict";
interface Placed { bucket: Bucket; note: string; related: readonly RequirementItem[] }

function place(item: RequirementItem, sentence: Sentence | undefined, originals: readonly RequirementItem[], open: ReadonlySet<string>): Placed {
  let related = originals.filter(o => sameSubject(o, item));
  // Ruling out one amount or date says nothing about a different one.
  if (item.type === "exclusion" && (item.decisionId === "budget" || item.decisionId === "deadline")) {
    related = related.filter(o => agreement(o, item) === "same");
  }
  const said = sentence?.text ?? item.evidence[0].text;
  const result = (bucket: Bucket, note: string): Placed => ({ bucket, note, related });
  if (sentence?.question) return result("uncertain", "Asked as a question, not stated.");

  if (item.status === "unclear" && !item.conflictsWith?.length) {
    const reaffirms = REAFFIRM.test(said) && !NEGATION.test(said) && WEAK_DOUBT.test(item.explanation ?? "")
      && related.some(o => o.type === item.type && !open.has(o.id));
    if (reaffirms) return result("reaffirmed", "The reply keeps something already in your request.");
    // A date without a year, or a relative one, is still a definite statement.
    if (!/^Relative date|^Relative or partial date/.test(item.explanation ?? "")) return result("uncertain", item.explanation ?? "The wording is not definite.");
  }

  if (!related.length) {
    return item.type === "exclusion" ? result("newExclusions", "The client rules this out. Nothing about it was found in your request.")
      : result("newRequirements", "Nothing about this was found in your request.");
  }
  const same = related.filter(o => o.type === item.type);
  if (item.type === "exclusion") {
    const already = same.length === related.length && same.every(o => !open.has(o.id) && (item.decisionId !== "responsibilities" || agreement(o, item) === "same"));
    return already ? result("reaffirmed", "Your request already rules this out.")
      : result("newExclusions", "Would remove or rule out something in your request.");
  }
  if (!same.length) return result("changes", "Reverses something your request ruled out.");
  const verdicts = same.map(o => ({ o, verdict: agreement(o, item) }));
  const match = verdicts.find(v => v.verdict === "same");
  if (match) {
    if (open.has(match.o.id)) return result("changes", "May settle a point that was still open in your request.");
    return same.length < related.length ? result("changes", "Your request both asks for this and rules it out.")
      : result("reaffirmed", "Already in your request. It is not a new item.");
  }
  if (verdicts.some(v => v.verdict === "contradicts")) return result("conflict", "Differs from your request. Confirm which applies.");
  return result("changes", "Differs from what your request says about this.");
}

export function analyzeReply(reply: ClientReply, list: FrozenQuestionList | null | undefined, analysis: AnalysisResult | null,
  { now = () => new Date() }: { now?: () => Date } = {}): ReplyAnalysisResult {
  const numberedAnswers = parseNumberedAnswers(reply, list);
  const brief = analysis ? generateProjectBrief(analysis) : null;
  // Only entries that passed the brief's own evidence checks are compared.
  const entries = brief ? [...brief.sections.flatMap(s => [...s.confirmed, ...s.unclear]), ...brief.exclusions] : [];
  const originals = analysis?.requirements.filter(r => entries.some(e => e.requirementId === r.id)) ?? [];
  const open = new Set(brief?.sections.flatMap(s => s.unclear.map(e => e.requirementId)) ?? []);
  const warnings: string[] = brief ? [] : ["There is no current analysis of your request, so nothing could be compared."];

  const masked = readable(reply.text, numberedAnswers);
  const parts = sentences(reply.text, masked);
  const evidence: ReplyEvidence[] = [];
  const buckets: Record<Exclude<Bucket, "conflict">, ReplyRequirement[]> = { newRequirements: [], changes: [], reaffirmed: [], newExclusions: [], uncertain: [] };
  const clashing: { item: RequirementItem; made: ReplyRequirement; originals: readonly RequirementItem[] }[] = [];
  const all: { item: RequirementItem; made: ReplyRequirement; bucket: Bucket }[] = [];

  for (const item of [...detected(masked)].sort((a, b) => a.evidence[0].start - b.evidence[0].start)) {
    const id = `${reply.id}-${item.id}`;
    // Quotations are re-cut from, and checked against, the reply itself.
    const quotes = item.evidence.flatMap((q, i): ReplyEvidence[] => {
      const text = reply.text.slice(q.start, q.end);
      return isExactQuote({ ...q, text }, reply.text) && blankFiller(text) === blankFiller(q.text)
        ? [{ id: `${id}-q${i + 1}`, replyId: reply.id, source: "reply", start: q.start, end: q.end, text }] : [];
    });
    const [first, ...rest] = quotes;
    if (!first) { warnings.push("A finding was dropped because its quotation could not be verified."); continue; }
    // The detectors read the plain copy; show and compare the client's real words.
    const real: RequirementItem = { ...item, evidence: [{ ...item.evidence[0], text: first.text }] };
    const sentence = parts.find(s => first.start < s.end && s.start < first.end);
    const placed: Placed = brief ? place(real, sentence, originals, open)
      : { bucket: "uncertain", note: "Not compared with your request.", related: [] };
    const made: ReplyRequirement = { id, replyId: reply.id, decisionId: item.decisionId, type: item.type, evidence: [first, ...rest],
      relatedRequirementIds: placed.related.map(o => o.id), note: placed.note };
    evidence.push(...quotes);
    all.push({ item: real, made, bucket: placed.bucket });
  }

  // The reply can contradict itself. Both sides are then kept together.
  const definite = all.filter(a => a.bucket !== "uncertain");
  for (const a of all) {
    const rivals = a.bucket === "uncertain" ? [] : definite.filter(b => b !== a && sameSubject(a.item, b.item)
      && (a.item.type === b.item.type ? agreement(a.item, b.item) === "contradicts"
        : a.item.decisionId !== "budget" && a.item.decisionId !== "deadline" ? true : agreement(a.item, b.item) === "same"));
    if (rivals.length || a.bucket === "conflict") {
      const related = originals.filter(o => a.made.relatedRequirementIds.includes(o.id));
      clashing.push({ item: a.item, originals: related,
        made: rivals.length ? { ...a.made, note: "The reply says different things about this. Ask which applies." } : a.made });
    } else buckets[a.bucket].push(a.made);
  }
  const conflicts: ReplyConflict[] = [];
  const grouped = new Set<number>();
  clashing.forEach((first, i) => {
    if (grouped.has(i)) return;
    const group = clashing.filter((other, j) => !grouped.has(j) && (j === i || sameSubject(first.item, other.item)) && grouped.add(j));
    const quotes = group.flatMap(g => g.originals).flatMap(o => o.evidence);
    const made = group.map(g => g.made);
    conflicts.push({ id: `${made[0]!.id}-conflict`, decisionId: first.item.decisionId,
      explanation: quotes.length ? "The reply and your request disagree." : "The reply disagrees with itself.",
      originalEvidence: quotes.filter((q, k) => quotes.findIndex(o => o.id === q.id) === k),
      replyRequirements: [made[0]!, ...made.slice(1)] });
  });

  const unclassified: UnclassifiedText[] = [];
  for (const s of parts) {
    if (evidence.some(q => q.start < s.end && s.start < q.end)) continue;
    unclassified.push({ start: s.start, end: s.end, text: s.text, reason: s.question ? "A question. Answer or check it yourself." : "Not understood by the local rules. Read it yourself." });
  }
  for (const line of reply.text.matchAll(/^[ \t]*>[^\r\n]*/gm)) {
    unclassified.push({ start: line.index, end: line.index + line[0].length, text: line[0], reason: "Quoted text, not read as new." });
  }
  unclassified.sort((a, b) => a.start - b.start);

  return { replyId: reply.id, replyUpdatedAt: reply.updatedAt, snapshotId: reply.snapshotId, requestRef: brief?.requestRef ?? null,
    numberedAnswers, ...buckets, conflicts, unclassified, evidence, warnings: [...new Set(warnings)], analyzedAt: now().toISOString() };
}
