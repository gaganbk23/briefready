import { useRef, useState } from "react";
import { Check, ClipboardCopy } from "lucide-react";
import { COPY_FAILURE, COPY_SUCCESS, copyQuestions, exportQuestionsAsText, markCopied } from "@/lib/copyQuestions";
import type { AppState, ClientQuestion, FrozenQuestionList } from "@/types/briefready";

interface Props {
  lists: readonly FrozenQuestionList[]; drafting: boolean; questions: readonly ClientQuestion[];
  source: { requestRef: string; sourceId: string } | null; copiedAt: Readonly<Record<string, string>>;
  update: (p: Partial<AppState>) => void; hasOpenEdit: () => boolean;
}
type Outcome = Awaited<ReturnType<typeof copyQuestions>>;

export default function CopyQuestions({ lists, drafting, questions, source, copiedAt, update, hasOpenEdit }: Props) {
  const [note, setNote] = useState({ text: "", drafting });
  const [failed, setFailed] = useState<Outcome | null>(null);
  const busy = useRef(false);
  const latest = lists.at(-1);
  const preview = exportQuestionsAsText(drafting ? { questions } : latest!);
  // A fallback is valid only while it still matches what would be copied now.
  const fallback = failed?.text === preview ? failed : null;
  const copied = !drafting && latest ? copiedAt[latest.id] : undefined;

  const lock = (outcome: Outcome, text: string) => {
    update({ frozenLists: outcome.frozenLists, drafting: false, copiedAt: markCopied(copiedAt, outcome.list.id) });
    setFailed(null); setNote({ text, drafting: false });
  };
  const copy = async () => {
    if (busy.current) return;
    if (drafting && hasOpenEdit()) return setNote({ text: "Save or clear your open edit before copying.", drafting });
    busy.current = true;
    try {
      const outcome = await copyQuestions(lists, drafting, questions, source ?? { requestRef: "", sourceId: "" });
      if (outcome.copied) return lock(outcome, COPY_SUCCESS);
      setFailed(outcome); setNote({ text: COPY_FAILURE, drafting });
    } catch (error) {
      setNote({ text: error instanceof Error ? error.message : "The questions could not be copied.", drafting });
    } finally { busy.current = false; }
  };

  return (<div className="card space-y-3">
    <div className="doc-actions">
      <button type="button" className="btn primary lg" onClick={copy}><ClipboardCopy size={16} aria-hidden />Copy Questions</button>
      {copied && <span className="badge badge-confirmed"><Check size={14} aria-hidden />Copied and locked, first copied {new Date(copied).toLocaleDateString("en-GB", { dateStyle: "long" })}</span>}
    </div>
    {drafting && <p className="text-sm text-slate-600">The first successful copy locks all {questions.length} questions.</p>}
    <p role="status" className={failed ? "error" : "type-label"}>{note.drafting === drafting ? note.text : ""}</p>
    {fallback && <div className="space-y-2">
      <label className="block text-sm">Question text to copy
        <textarea readOnly autoFocus className="field mt-1 min-h-48 font-mono text-xs" value={fallback.text} onFocus={e => e.target.select()} /></label>
      {drafting && <><p className="text-sm">The list is not locked yet. Once you have sent this text, lock it so replies match these numbers.</p>
        <button type="button" className="btn" onClick={() => lock(fallback, "The numbered question list is now locked.")}>I copied it, lock this list</button></>}
    </div>}
    <details><summary className="cursor-pointer text-sm font-semibold text-royal">Preview what your client will receive</summary>
      <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm">{preview}</pre></details>
  </div>);
}
