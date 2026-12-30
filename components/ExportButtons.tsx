import { checklistFor } from "@/lib/checklistSync";
import { useState } from "react";
import { ClipboardCopy, FileCode } from "lucide-react";
import { copyToClipboard, exportBriefAsMarkdown, exportBriefAsText } from "@/lib/exportBrief";
import type { AppState } from "@/types/briefready";

const FORMATS = { Text: exportBriefAsText, Markdown: exportBriefAsMarkdown };
type Format = keyof typeof FORMATS;

export default function ExportButtons({ state, unsaved }: { state: AppState; unsaved: boolean }) {
  const [message, setMessage] = useState("");
  const [fallback, setFallback] = useState("");
  const [failed, setFailed] = useState(false);
  const copy = async (format: Format) => {
    setMessage(""); setFallback(""); setFailed(false);
    let text: string;
    try {
      text = FORMATS[format](state.projectBrief!, { notes: state.addedByUs, requirements: state.analysis?.requirements, done: state.checklist, items: checklistFor(state).items });
    } catch (error) { setFailed(true); return setMessage(error instanceof Error ? error.message : "The brief could not be exported."); }
    const note = unsaved ? " Unsaved changes are not included." : "";
    if (await copyToClipboard(text)) return setMessage(`Copied as ${format}.${note}`);
    setFallback(text); setFailed(true);
    setMessage(`Could not access the clipboard. Select the text below and copy it yourself.${note}`);
  };
  return (<div className="export">
    <div className="doc-actions">{(Object.keys(FORMATS) as Format[]).map(f => { const Icon = f === "Text" ? ClipboardCopy : FileCode; return <button key={f} type="button" className="btn" onClick={() => copy(f)}><Icon size={16} aria-hidden />Copy as {f}</button>; })}</div>
    <p role="status" className={failed ? "error" : "type-label"}>{message}</p>
    {fallback && <label className="block text-sm">Brief to copy
      <textarea readOnly autoFocus className="field mt-1 min-h-48 font-mono text-xs" value={fallback} onFocus={e => e.target.select()} /></label>}
  </div>);
}
