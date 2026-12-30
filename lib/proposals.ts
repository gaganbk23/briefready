import { isExactQuote } from "./analysisResult";
import { agreement, sameSubject } from "./replyCompare";
import type {
  AnalysisResult, AnswerReference, BriefEntry, ChangeType, DecisionId, DecisionStatus, EvidenceQuote, FrozenQuestionList,
  ParsedClientAnswer, ParsedReplyResult, ProjectBrief, ProposalWarning, ProposedChange, ReplyAnalysisResult, ReplyEvidence,
  ReplyRequirement, RequirementItem,
} from "../types/briefready";

/*
 * Turns what was already read from a reply into suggestions to review. It reads no reply text itself
 * except to verify quotations, and changes none of its inputs.
 */

export const NOT_SPECIFIED = "Not specified.";

const unique = <T>(items: readonly T[], key: (item: T) => string) => items.filter((v, i) => items.findIndex(o => key(o) === key(v)) === i);
const quoted = (texts: readonly string[]) => [...new Set(texts)].map(t => `“${t}”`).join(" and ");
const join = (...parts: (string | null | undefined)[]) => [...new Set(parts.filter(Boolean))].join(" ") || null;

interface Known { entry: BriefEntry; status: "confirmed" | "unclear"; item?: RequirementItem }

/** What the brief currently says, limited to quotations that check out against the request. */
function knowledge(analysis: AnalysisResult, brief: ProjectBrief) {
  const all: Known[] = [
    ...brief.sections.flatMap(s => [...s.confirmed.map(entry => ({ entry, status: "confirmed" as const })), ...s.unclear.map(entry => ({ entry, status: "unclear" as const }))]),
    ...brief.exclusions.map(entry => ({ entry, status: "confirmed" as const })),
  ];
  return new Map(all.filter(k => k.entry.evidence.length && k.entry.evidence.every(q => isExactQuote(q, analysis.request)))
    .map(k => [k.entry.requirementId, { ...k, item: analysis.requirements.find(r => r.id === k.entry.requirementId) }]));
}

function describe(known: readonly Known[]): { previousValue: string; previousStatus: DecisionStatus; originalEvidence: EvidenceQuote[] } {
  if (!known.length) return { previousValue: NOT_SPECIFIED, previousStatus: "missing", originalEvidence: [] };
  const text = (k: Known) => {
    const words = quoted(k.entry.evidence.map(q => q.text));
    return k.entry.type === "exclusion" ? `${k.status === "unclear" ? "Unresolved, ruled out" : "Ruled out"}: ${words}`
      : k.status === "unclear" ? `Unresolved: ${words}` : words;
  };
  return { previousValue: known.map(text).join("\n"), previousStatus: known.some(k => k.status === "unclear") ? "unclear" : "confirmed",
    originalEvidence: unique(known.flatMap(k => k.entry.evidence), q => q.id) };
}

/** "Quickly" names no date, and "flexible" no amount: a definite reply settles them, it does not oppose them. */
function vague(k: Known): boolean {
  if (k.status !== "unclear" || !k.item) return false;
  const text = k.entry.evidence.map(q => q.text).join(" ");
  if (k.entry.decisionId === "budget") return !k.item.details?.amount;
  return k.entry.decisionId === "deadline" && !/\d|\b(?:jan|feb|mar|apr|may|june?|july?|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun|day|week|month|year|tomorrow)/i.test(text);
}

type Source = "new" | "change" | "exclusion" | "reaffirmed" | "conflict";
const UPDATE: Partial<Record<DecisionId, ChangeType>> = { deadline: "changed_deadline", budget: "changed_budget", responsibilities: "changed_responsibility" };

interface Finding { items: ReplyRequirement[]; source: Source; decisionId: DecisionId }

/** A stand-in with just enough shape for the subject comparison already used by the reply analysis. */
const asItem = (i: ReplyRequirement): RequirementItem =>
  ({ id: i.id, decisionId: i.decisionId, type: i.type, status: "confirmed", evidence: [{ ...i.evidence[0], requirementId: i.id, source: "reply" }] });

/** The same point made twice in different words becomes one finding with all its quotations. */
function group(findings: readonly Finding[]): Finding[] {
  const out: Finding[] = [];
  for (const finding of findings) {
    const [first] = finding.items;
    const match = finding.source === "conflict" ? undefined : out.find(o => {
      const other = o.items[0]!;
      if (o.source !== finding.source || o.decisionId !== finding.decisionId || other.type !== first!.type) return false;
      const a = [...other.relatedRequirementIds].sort().join(), b = [...first!.relatedRequirementIds].sort().join();
      return a === b && sameSubject(asItem(other), asItem(first!));
    });
    if (match) match.items.push(...finding.items);
    else out.push({ ...finding, items: [...finding.items] });
  }
  return out;
}

export function generateProposedChanges(
  originalAnalysis: AnalysisResult,
  currentProjectBrief: ProjectBrief,
  parsedReplyResult: ParsedReplyResult,
  replyAnalysisResult: ReplyAnalysisResult,
  frozenQuestionList: FrozenQuestionList | null | undefined,
  /** The saved reply, needed to verify every quotation from it. */
  replyText: string,
): { proposals: ProposedChange[]; warnings: ProposalWarning[] } {
  const { replyId, analyzedAt: createdAt } = replyAnalysisResult;
  const warnings: ProposalWarning[] = [];
  const warn = (reason: string, text: string) => warnings.push({ id: `${replyId}-W${warnings.length + 1}`, reason, text });
  const stop = (reason: string) => { warn(reason, replyText); return { proposals: [], warnings }; };
  if (currentProjectBrief.requestRef !== replyAnalysisResult.requestRef) return stop("The reply was compared with a different version of your request. Review the reply again.");
  if (parsedReplyResult.replyId !== replyId) return stop("These results belong to different replies.");

  const known = knowledge(originalAnalysis, currentProjectBrief);
  const lookup = (ids: readonly string[]) => ids.flatMap(id => known.get(id) ?? []);
  const verified = (e: ReplyEvidence) => e.source === "reply" && e.replyId === replyId && e.text !== "" && replyText.slice(e.start, e.end) === e.text;
  const proposals: ProposedChange[] = [];
  const base = { replyId, reviewStatus: "pending" as const, createdAt };

  // Free-text findings.
  const { newRequirements, changes, newExclusions, reaffirmed, conflicts, uncertain, unclassified } = replyAnalysisResult;
  const conflictNotes = new Map<string, { explanation: string; original: readonly EvidenceQuote[] }>();
  const findings: Finding[] = [
    ...([["new", newRequirements], ["change", changes], ["exclusion", newExclusions], ["reaffirmed", reaffirmed]] as const)
      .flatMap(([source, items]) => items.map(i => ({ source, decisionId: i.decisionId, items: [i] }))),
    ...conflicts.map(c => {
      conflictNotes.set(c.replyRequirements[0].id, { explanation: c.explanation, original: c.originalEvidence });
      return { source: "conflict" as const, decisionId: c.decisionId, items: [...c.replyRequirements] };
    }),
  ];

  for (const finding of group(findings)) {
    const items = finding.items.filter(i => {
      const ok = i.evidence.every(verified);
      if (!ok) warn("A quotation could not be verified against the reply, so nothing was proposed from it.", i.evidence[0].text);
      return ok;
    });
    if (!items.length) continue;
    const { decisionId } = finding;
    const ids = [...new Set(items.flatMap(i => i.relatedRequirementIds))];
    const before = lookup(ids);
    if (ids.length && !before.length) {
      items.forEach(i => warn("It refers to a requirement that was left out of your brief.", i.evidence[0].text));
      continue;
    }
    const replyEvidence = unique(items.flatMap(i => i.evidence), e => `${e.start}-${e.end}`);
    const excluding = items.every(i => i.type === "exclusion");
    // The reply opposing itself cannot be turned into a change either way. One date written twice does not.
    const said = (i: ReplyRequirement) => i.evidence[0].text.toLowerCase().replace(/\s+/g, " ");
    const selfConflict = finding.source === "conflict" && items.slice(1).some(i => i.type !== items[0]!.type
      || (decisionId === "deadline" ? agreement(asItem(items[0]!), asItem(i)) !== "same" : said(items[0]!) !== said(i)));
    const settles = before.length > 0 && before.every(vague);
    const reverses = before.some(k => (k.entry.type === "exclusion") !== excluding);
    let changeType: ChangeType;
    let conflict: string | null = null;
    let explanation = items[0]!.note;

    if (selfConflict) {
      changeType = "conflict_clarification";
      conflict = "The reply says different things about this. Ask your client which applies.";
    } else if (finding.source === "reaffirmed") changeType = "reaffirmed";
    else if (finding.source === "new") changeType = "new_requirement";
    else if (finding.source === "exclusion") {
      changeType = before.some(k => k.entry.type === "requirement") ? "removed_requirement" : "new_exclusion";
      if (changeType === "removed_requirement") conflict = "Your request asked for this and the reply rules it out. Confirm the removal with your client.";
    } else {
      changeType = UPDATE[decisionId] ?? "updated_requirement";
      if (finding.source === "conflict" && settles) explanation = "Your request gave no definite value. The reply now states one.";
      else if (finding.source === "conflict") conflict = "Your request and the reply give different values. Confirm which applies.";
      else if (decisionId === "responsibilities" && !settles) conflict = "Your request and the reply assign this differently. Confirm who is responsible.";
      else if (reverses) conflict = "Your request ruled this out and the reply now asks for it. Confirm the change with your client.";
    }

    const old = describe(before);
    const proposedValue = items.map(i => `${i.type === "exclusion" ? "Ruled out" : "Client’s reply"}: “${i.evidence[0].text}”`);
    proposals.push({ ...base, id: `CHG-${items[0]!.id}`, decisionId, requirementIds: ids, changeType, ...old,
      proposedValue: [...new Set(proposedValue)].join("\n"),
      proposedStatus: changeType === "conflict_clarification" ? "unclear" : "confirmed",
      originalEvidence: unique([...old.originalEvidence, ...(conflictNotes.get(items[0]!.id)?.original ?? [])], q => q.id),
      replyEvidence, answers: [], explanation, conflict });
  }

  // Numbered answers: only those the parser accepted, against the list they were matched to.
  const list = frozenQuestionList;
  const answers = parsedReplyResult.validAnswers;
  if (answers.length && (!list || list.id !== parsedReplyResult.snapshotId || answers.some(a => a.snapshotId !== list.id))) {
    answers.forEach(a => warn("The question list for this answer is not available.", a.rawText));
  } else if (answers.length && list!.requestRef && list!.requestRef !== currentProjectBrief.requestRef) {
    answers.forEach(a => warn("It answers a question list made for an earlier version of your request, so it was not compared.", a.rawText));
  } else {
    const questions = new Map<string, ParsedClientAnswer[]>();
    for (const a of answers) {
      const question = list?.questions.find(q => q.id === a.questionId && q.number === a.questionNumber);
      const option = question?.answerOptions?.find(o => o.optionLabel === a.optionLabel);
      const matches = question && replyText.slice(a.start, a.end) === a.rawText && (a.kind !== "option" || (option && option.optionValue === a.optionText));
      if (!matches) warn("The answer no longer matches the reply or its question list.", a.rawText);
      else questions.set(question.id, [...(questions.get(question.id) ?? []), a]);
    }
    for (const [questionId, group] of questions) {
      const question = list!.questions.find(q => q.id === questionId)!;
      const ids = question.requirementIds.filter(id => known.has(id));
      if (question.requirementIds.length && !ids.length) {
        group.forEach(a => warn("It is about a requirement that is not in your brief.", a.rawText));
        continue;
      }
      let old = describe(lookup(ids));
      if (!ids.length) {
        // Not tied to one statement: show where the whole decision stands.
        const sections = question.covers.map(id => currentProjectBrief.sections.find(s => s.decisionId === id)!);
        const inSection = [...known.values()].filter(k => question.covers.includes(k.entry.decisionId));
        const status = sections.some(s => s.status === "unclear") ? "unclear" as const : sections.every(s => s.status === "missing") ? "missing" as const : "confirmed" as const;
        old = { ...describe(inSection), previousStatus: status };
      }
      const refs = group.map((a): AnswerReference => ({ snapshotId: list!.id, questionId, questionNumber: a.questionNumber, questionText: question.text,
        optionLabel: a.optionLabel, optionText: a.optionText, response: a.response?.text ?? null }));
      const chosen = refs.map(r => r.optionText ?? r.response!);
      const undecided = refs.some(r => r.response !== null || /^(?:not sure|partly)\b/i.test(r.optionText ?? ""));
      proposals.push({ ...base, id: `CHG-${group[0]!.id}`, decisionId: question.decisionId, requirementIds: ids, changeType: "client_answer", ...old,
        proposedValue: chosen.join("\n"), proposedStatus: undecided ? "unclear" : "confirmed",
        replyEvidence: group.map((a, i): ReplyEvidence => ({ id: `${a.id}-e${i + 1}`, replyId, source: "reply", start: a.start, end: a.end, text: a.rawText })),
        answers: refs, conflict: null,
        explanation: refs.some(r => r.response !== null) ? "The client wrote this in answer to your question. It has not been interpreted."
          : "The client selected a choice you suggested. It is not a quotation from the request." });
    }
  }

  // Answers and free text about the same thing are never merged unless they plainly say the same.
  const singleton = (p: ProposedChange) => p.decisionId === "deadline" || p.decisionId === "budget";
  const overlaps = (a: ProposedChange, b: ProposedChange) => a.requirementIds.some(id => b.requirementIds.includes(id)) || (singleton(a) && a.decisionId === b.decisionId);
  const marked = proposals.map(p => {
    const others = proposals.filter(o => o !== p && overlaps(p, o) && (p.answers.length || o.answers.length) && !agrees(p, o));
    return others.length ? { ...p, proposedStatus: "unclear" as const,
      conflict: join(p.conflict, "The reply also addresses this elsewhere. Check that the two agree before using either.") } : p;
  });

  for (const a of [...parsedReplyResult.invalidAnswers, ...parsedReplyResult.ambiguousAnswers, ...parsedReplyResult.unrecognizedCodes]) warn(a.problem ?? "This answer could not be used.", a.rawText);
  for (const u of uncertain) warn(`Not definite enough to propose. ${u.note}`, u.evidence[0].text);
  for (const u of unclassified) warn(u.reason, u.text);
  return { proposals: marked, warnings };
}

/** The same date or amount said two ways. Anything else is left for a person to compare. */
function agrees(a: ProposedChange, b: ProposedChange): boolean {
  if (a.decisionId !== b.decisionId) return false;
  const said = (p: ProposedChange) => p.answers.length ? p.answers.map(r => r.optionText ?? r.response!) : p.replyEvidence.map(e => e.text);
  const item = (text: string): RequirementItem =>
    ({ id: "x", decisionId: a.decisionId, type: "requirement", status: "confirmed", evidence: [{ id: "x", requirementId: "x", source: "reply", text, start: 0, end: text.length }] });
  return said(a).every(x => said(b).every(y => {
    if (a.decisionId === "deadline") return agreement(item(x), item(y)) === "same";
    const digits = (t: string) => t.replace(/(?<=\d),(?=\d)/g, "").match(/\d+(?:\.\d+)?/g)?.join(" ");
    return a.decisionId === "budget" && digits(x) !== undefined && digits(x) === digits(y);
  }));
}
