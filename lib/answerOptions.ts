import type { AnalysisResult, AnswerMode, AnswerOption, ClientQuestion, QuestionEdit } from "../types/briefready";

export type Answers = Required<Pick<ClientQuestion, "answerMode" | "answerOptions" | "allowOther" | "allowsMultipleSelection">>;
const LABELS = ["A", "B", "C"] as const;
const key = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() || text.trim();
const unique = (values: readonly string[]) => values.map(v => v.trim()).filter((v, i, all) => v && all.findIndex(o => key(o) === key(v)) === i);

/** No usable choices means free text. */
function answers(values: readonly string[], mode: AnswerMode = "choice_other", multiple = false): Answers {
  const answerOptions: AnswerOption[] = unique(values).slice(0, 3).map((optionValue, i) => ({ optionLabel: LABELS[i]!, optionValue }));
  if (!answerOptions.length) return { answerMode: "text", answerOptions, allowOther: false, allowsMultipleSelection: false };
  return { answerMode: mode, answerOptions, allowOther: mode === "choice_other", allowsMultipleSelection: multiple };
}
const owner = (it: string) => [`I will provide ${it}.`, `You will provide ${it}.`, "We will share the responsibility."];

/** Deterministic. Reads the analysis only to see what the question is about; changes nothing. */
export function generateAnswerOptions(question: ClientQuestion, analysis: AnalysisResult): Answers {
  const { decisionId, evidence, covers } = question;
  const quotes = unique(evidence.map(q => q.text));
  if (covers.length > 1) return answers([]);
  // A contradiction: the only fair choices are the client's own statements. Too many to list means free text.
  if (question.id.includes("-conflict-")) return answers(quotes.length <= 3 ? quotes.map(q => `“${q}”`) : []);
  switch (decisionId) {
    case "content": return answers(owner(evidence.length ? "it" : "them"));
    case "responsibilities": return answers(["I will handle this.", "You will handle this.", "We will share the responsibility."]);
    case "devices": return answers(["Desktop and laptop.", "Mobile phones and tablets.", "All of these devices."]);
    case "maintenance": return answers(["Yes, ongoing support.", "Only for a short period after delivery.", "No, not needed."]);
    case "goal": case "audience": return answers(evidence.length ? ["Yes, that is right.", "Partly.", "No."] : []);
    case "deliverables": case "pages_features": {
      const asked = question.requirementIds.every(id => analysis.requirements.find(r => r.id === id)?.type === "requirement");
      if (!evidence.length || !asked || quotes.length > 3) return answers([]);
      return quotes.length === 1 ? answers(["Include it in the first version.", "Add it later.", "Leave it out."], "single")
        : answers(quotes.map(q => `Include “${q}”.`), "choice_other", true);
    }
    // Dates, amounts, website links and acceptance criteria need the client's own words.
    default: return answers([]);
  }
}

/** The question as it will be sent: generated, unless the freelancer edited this exact one. */
export function applyEdit(question: ClientQuestion, edits: readonly QuestionEdit[], requestRef: string): ClientQuestion {
  const edit = edits.find(e => e.questionId === question.id && e.requestRef === requestRef && e.originalText === question.text);
  if (!edit) return question;
  return { ...question, text: edit.text, ...answers(edit.options, question.answerMode === "single" ? "single" : "choice_other", question.allowsMultipleSelection) };
}

/** Saving the generated wording and choices again removes the edit. */
export function saveQuestionEdit(edits: readonly QuestionEdit[], original: ClientQuestion, requestRef: string, text: string, lines: readonly string[], now = new Date().toISOString()): { edits: readonly QuestionEdit[]; error?: string } {
  const options = unique(lines);
  if (!text.trim()) return { edits, error: "The question cannot be empty." };
  if (options.length > 3) return { edits, error: "Use up to three choices (A, B and C)." };
  const others = edits.filter(e => e.questionId !== original.id);
  const same = text.trim() === original.text && JSON.stringify(options) === JSON.stringify((original.answerOptions ?? []).map(o => o.optionValue));
  return { edits: same ? others : [...others, { questionId: original.id, requestRef, originalText: original.text, text: text.trim(), options, updatedAt: now }] };
}
