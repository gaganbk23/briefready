import { CircleCheck, CircleHelp, CircleX, Copy, TriangleAlert } from "lucide-react";
import type { FrozenQuestionList, ParsedClientAnswer, ParsedReplyResult } from "@/types/briefready";

const STYLE = {
  valid: { label: "Valid", badge: "badge-confirmed", Icon: CircleCheck },
  invalid: { label: "Invalid", badge: "badge-missing", Icon: CircleX },
  ambiguous: { label: "Needs review", badge: "badge-unclear", Icon: TriangleAlert },
  duplicate: { label: "Duplicate", badge: "badge-rejected", Icon: Copy },
  unrecognized: { label: "Unrecognized", badge: "badge-unclear", Icon: CircleHelp },
} as const;
const HEADLINE = {
  parsed: "All numbered answers matched your question list.",
  needs_review: "Some items need your attention.",
  no_answers: "No numbered answers were found.",
  error: "Numbered answers could not be read.",
} as const;

function Answer({ answer: a, list }: { answer: ParsedClientAnswer; list?: FrozenQuestionList }) {
  const { label, badge, Icon } = STYLE[a.status];
  const question = list?.questions.find(q => q.id === a.questionId);
  return (<li className="finding">
    <p className="flex flex-wrap items-center gap-2"><span className={`badge ${badge}`}><Icon size={14} aria-hidden />{label}</span>
      <strong>Question {a.questionNumber}{question ? `. ${question.text}` : ""}</strong></p>
    {a.optionText !== null && <p><strong>{a.optionLabel})</strong> {a.optionText}</p>}
    {a.response && <p className="whitespace-pre-wrap"><strong>{a.kind === "other" ? "Other response" : "Written answer"}:</strong> {a.response.text}</p>}
    {a.problem && <p>{a.problem}</p>}
    <p className="quote-block">From the reply: “{a.rawText}” <span className="type-meta">(characters {a.start}–{a.end})</span></p>
  </li>);
}

/** A read-only preview. Nothing here changes the brief. */
export default function ParsedReplyPreview({ result, list, hideFreeText }: { result: ParsedReplyResult; list?: FrozenQuestionList; hideFreeText?: boolean }) {
  const sections: [string, readonly ParsedClientAnswer[]][] = [
    ["Valid answers", result.validAnswers.filter(a => a.kind !== "other")],
    ["Other responses", result.validAnswers.filter(a => a.kind === "other")],
    ["Answers to clarify", result.ambiguousAnswers],
    ["Invalid answers", result.invalidAnswers],
    ["Duplicate answers", result.duplicateAnswers],
    ["Unrecognized codes", result.unrecognizedCodes],
  ];
  return (<section aria-labelledby="parsed-title" className="card space-y-4 break-words">
    <div><h2 id="parsed-title" className="type-section">Numbered answers</h2>
      <p className="text-sm font-semibold">{HEADLINE[result.status]}</p>
      <p className="text-sm text-slate-600">This is a preview. No changes are proposed or applied to your project brief.</p></div>
    {result.warnings.length > 0 && <div role="alert"><ul className="list-disc space-y-1 rounded-xl border border-amber-300 bg-amber-50 py-3 pl-8 pr-3 text-sm text-amber-900">
      {result.warnings.map(w => <li key={w}>{w}</li>)}</ul></div>}
    {sections.map(([title, answers]) => answers.length > 0 && <details key={title} open className="group-block">
      <summary><h3 className="type-card">{title} ({answers.length})</h3></summary>
      <ul className="space-y-2">{answers.map(a => <Answer key={a.id} answer={a} list={list} />)}</ul></details>)}
    {!hideFreeText && result.freeText.length > 0 && <div className="space-y-2">
      <h3 className="font-bold">Other text, not yet analysed ({result.freeText.length})</h3>
      <ul className="space-y-2">{result.freeText.map(f => <li key={f.start} className="whitespace-pre-wrap rounded-xl border border-dashed border-line p-3 text-sm">{f.text}
        <span className="block text-xs text-slate-500">characters {f.start}–{f.end}</span></li>)}</ul></div>}
  </section>);
}
