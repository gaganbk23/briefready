import { copyToClipboard } from "./exportBrief";
import { finalize } from "./questionSnapshot";
import type { ClientQuestion, FrozenQuestionList } from "../types/briefready";

export const COPY_SUCCESS = "Questions copied successfully. The numbered question list is now locked.";
export const COPY_FAILURE = "Unable to access your clipboard. You can select and copy the question text manually.";

const REPLY = `HOW TO REPLY

You can answer using the question number and option letter.

Example: 1B, 2A, 3C.

For questions with Other or written responses, simply include your answer after the question number.`;

export function exportQuestionsAsText(list: Pick<FrozenQuestionList, "questions">): string {
  if (!list.questions.length) throw new Error("There are no questions to copy.");
  const blocks = list.questions.map(q => {
    const options = [...(q.answerOptions ?? []).map(o => `   ${o.optionLabel}) ${o.optionValue}`),
      ...(q.allowOther ? [`   Other: Please ${q.decisionId === "devices" || q.allowsMultipleSelection ? "specify" : "explain"}.`] : [])];
    // Indented continuation lines cannot be mistaken for another question number.
    const text = `${q.number}. ${q.text.replace(/\r?\n/g, "\n   ")}${q.allowsMultipleSelection ? "\n   (Choose all that apply.)" : ""}`;
    return options.length ? `${text}\n\n${options.join("\n")}` : text;
  });
  return ["BRIEFREADY — QUESTIONS FOR YOUR PROJECT", "Please answer the following questions so we can finalize the project scope.", ...blocks, REPLY].join("\n\n") + "\n";
}

/**
 * Exports the finalized list, or a new snapshot of the draft. The caller saves `frozenLists`
 * only when `copied` is true, so a failed copy leaves the draft as it was.
 */
export async function copyQuestions(lists: readonly FrozenQuestionList[], drafting: boolean, questions: readonly ClientQuestion[],
  meta: { requestRef: string; sourceId: string }, write: (text: string) => Promise<boolean> = copyToClipboard) {
  const result = finalize(lists, drafting, questions, meta);
  const list = result.frozenLists.at(-1)!;
  const text = exportQuestionsAsText(list);
  return { ...result, list, text, copied: await write(text) };
}

/** Keeps the first copy time. */
export const markCopied = (copiedAt: Readonly<Record<string, string>>, id: string, now = new Date().toISOString()) =>
  copiedAt[id] ? copiedAt : { ...copiedAt, [id]: now };
