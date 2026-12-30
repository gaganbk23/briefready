import { findConflicts } from "./analysisResult";
import { ruledOut } from "./checklist";
import { generateProjectBrief } from "./projectBrief";
import type { AnalysisResult, BriefEntry, ClientQuestion, DecisionId } from "../types/briefready";

export const INITIAL_QUESTIONS = 5;
export const PRIORITY_NAMES = ["Scope", "Deadline", "Content", "Definition of done", "Design", "Other open points"] as const;

/** Asking order. */
const ORDER: readonly [DecisionId, ClientQuestion["priority"]][] = [
  ["goal", 1], ["deliverables", 1], ["pages_features", 1], ["deadline", 2], ["content", 3], ["definition_of_done", 4], ["design", 5],
  ["audience", 6], ["devices", 6], ["budget", 6], ["responsibilities", 6], ["maintenance", 6],
];

const missingText = (id: DecisionId, noun: string): string => ({
  goal: `What is the main purpose of the ${noun}?`,
  audience: "Who is the main audience you want to reach?",
  deliverables: "What exactly do you need delivered for this project?",
  pages_features: "Which pages and features should be included in the first version?",
  content: `Who will provide the ${noun} text and images — you, us, or both?`,
  design: "Could you share two websites whose visual style you like?",
  devices: `Which devices must the ${noun} support?`,
  deadline: "What exact date must the project be completed or launched?",
  budget: "What is your approximate project budget?",
  responsibilities: "Who will handle hosting, domain setup and other project responsibilities?",
  definition_of_done: "What must work or be completed before you approve the final project?",
  maintenance: "Do you require ongoing maintenance or technical support after delivery?",
})[id];

/** `said` is the client's own wording, already in quotation marks. */
const unclearText = (id: DecisionId, said: string, noun: string): string => ({
  goal: `You mentioned ${said}. Is this the main purpose of the ${noun}?`,
  audience: `You mentioned ${said}. Is this the main audience you want to reach?`,
  deliverables: `You mentioned ${said}. Should this be delivered as part of the first version?`,
  pages_features: `You mentioned ${said}. Should this be included in the first version, or left out?`,
  content: `You mentioned ${said}. Who will provide this content, and is it already available?`,
  design: "Which two websites represent the visual style you want?",
  devices: `You mentioned ${said}. Which devices must the ${noun} support?`,
  deadline: `What exact date must the ${noun} be ${noun === "website" ? "launched" : "completed"}?`,
  budget: `You mentioned ${said}. What is the approximate amount, or your maximum, for this project?`,
  responsibilities: `You mentioned ${said}. Who will be responsible for this — you, us, or someone else?`,
  definition_of_done: `You mentioned ${said}. What exactly must work or be completed before you approve the project?`,
  maintenance: `You mentioned ${said}. Do you need ongoing maintenance or support after delivery, and for how long?`,
})[id];

const quoted = (entries: readonly BriefEntry[]) => [...new Set(entries.flatMap(e => e.evidence.map(q => `“${q.text}”`)))].join(" and ");

type Draft = Omit<ClientQuestion, "number" | "order" | "answerStatus">;

/** Deterministic. Reads only verified brief entries; rejected suggestions are never used. */
export function generateClientQuestions(analysis: AnalysisResult): ClientQuestion[] {
  const brief = generateProjectBrief(analysis);
  const noun = /\b(?:web ?site|site)\b/i.test(analysis.request) ? "website" : "project";
  const groups = [...analysis.conflicts, ...findConflicts(analysis.requirements)];
  const drafts: Draft[] = [];

  for (const [decisionId, priority] of ORDER) {
    const section = brief.sections.find(s => s.decisionId === decisionId)!;
    let open: BriefEntry[] = [...section.unclear];
    const add = (suffix: string, text: string, reason: string, entries: readonly BriefEntry[]) => drafts.push({
      id: `Q-${decisionId}${suffix}`, decisionId, covers: [decisionId], priority, text, reason,
      requirementIds: [...new Set(entries.map(e => e.requirementId))], evidence: entries.flatMap(e => e.evidence),
    });
    const conflict = (entries: readonly BriefEntry[]) => add(`-conflict-${entries[0]!.requirementId}`,
      decisionId === "deadline" ? `Your request mentions ${entries.length === 2 ? "two " : ""}different launch dates. Which date should we follow?`
        : `Your request says ${quoted(entries)}. Which should we follow?`,
      "These statements may contradict each other.", entries);

    for (const group of groups) {
      const clash = open.filter(e => group.requirementIds.includes(e.requirementId));
      if (clash.length < 2) continue;
      conflict(clash);
      open = open.filter(e => !clash.includes(e));
    }
    // Wording that is both asked for and ruled out, even if the analysis did not link the two.
    for (const entry of section.confirmed) {
      const against = brief.exclusions.filter(x => ruledOut({ ...brief, exclusions: [x] })(entry));
      if (against.length) conflict([entry, ...against]);
    }

    if (open.length) {
      add("", unclearText(decisionId, quoted(open), noun), [...new Set(open.map(e => e.reason))].join(" "), open);
    } else if (section.status === "missing" || (section.status === "unclear" && !section.unclear.length)) {
      add("", missingText(decisionId, noun), "The request has no verified statement about this.", []);
    }
  }

  // One question covers both scope decisions when neither was mentioned.
  const what = drafts.findIndex(d => d.id === "Q-deliverables" && !d.evidence.length);
  const pages = drafts.findIndex(d => d.id === "Q-pages_features" && !d.evidence.length);
  if (what >= 0 && pages >= 0) {
    drafts[what] = { ...drafts[what]!, covers: ["deliverables", "pages_features"],
      text: "What do you need delivered, and which pages and features should be in the first version?" };
    drafts.splice(pages, 1);
  }

  return drafts.filter((d, i) => drafts.findIndex(o => o.text === d.text) === i)
    .map((d, i) => ({ ...d, number: i + 1, order: i, answerStatus: "open" }));
}
