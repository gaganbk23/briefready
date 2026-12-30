import { generateClientQuestions } from "./clientQuestions";
import { generateProjectBrief } from "./projectBrief";
import { sourceIdOf } from "./questionSnapshot";
import type { AnalysisResult, ClientReply, FrozenQuestionList } from "../types/briefready";

/** The list a reply most likely answers: the chosen one, else the latest copied, else the latest finalized. */
export function replySnapshot(lists: readonly FrozenQuestionList[], copiedAt: Readonly<Record<string, string>>, selected?: string | null) {
  return lists.find(l => l.id === selected) ?? [...lists].reverse().find(l => copiedAt[l.id]) ?? lists.at(-1);
}

export function isOutdated(list: FrozenQuestionList, analysis: AnalysisResult) {
  return list.sourceId !== sourceIdOf(generateProjectBrief(analysis).requestRef, generateClientQuestions(analysis));
}

/** Stores the text untouched, replacing only the reply saved for the same question list. */
export function saveReply(replies: readonly ClientReply[], text: string, snapshotId: string | null, now = new Date().toISOString()): { replies: readonly ClientReply[]; error?: string } {
  if (!text.trim()) return { replies, error: "Paste your client's reply first. It cannot be empty." };
  const old = replies.find(r => r.snapshotId === snapshotId);
  if (old?.text === text) return { replies };
  const reply: ClientReply = { id: old?.id ?? `REPLY-${Date.parse(now).toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    text, snapshotId, createdAt: old?.createdAt ?? now, updatedAt: now, status: "ready" };
  return { replies: [...replies.filter(r => r !== old), reply] };
}
