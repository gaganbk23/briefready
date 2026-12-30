import { useState } from "react";
import { FileText, Loader2, MessageSquareText, Search, ShieldCheck } from "lucide-react";
import { EXAMPLE } from "@/lib/constants";
import { validateRequest } from "@/lib/request";
import type { Brief } from "@/lib/useBrief";

const FLOW = [["Paste request", MessageSquareText], ["Review evidence", Search], ["Create project brief", FileText]] as const;

export default function RequestStep({ state, saved, update, review, analyzing, analysisError }: Brief) {
  const [tried, setTried] = useState(false);
  const set = (request: string) => update({ request });
  const result = validateRequest(state.request);
  // The button is disabled while invalid, so the reason shows as soon as there is text.
  const error = !result.valid && (tried || result.error !== "empty") ? result.message : "";
  const problem = [!saved && "Could not save in this browser.", error, analysisError].filter(Boolean).join(" ");
  const status = analyzing ? "Analyzing your request…" : problem || (state.request ? "Saved in this browser." : "Paste your client’s request to continue.");
  return (<section className="enter request-screen">
    <div>
      <h2 className="type-page">Turn client requests into clear project briefs.</h2>
      <p className="type-support mt-2">Start with your client’s message. BriefReady will help identify confirmed requirements, missing details and questions that need clarification.</p>
    </div>
    <ol className="flow" aria-label="How it works">{FLOW.map(([name, Icon]) => (<li key={name}><span className="flow-icon"><Icon size={16} aria-hidden /></span>{name}</li>))}</ol>
    <div className="card">
      <label htmlFor="req" className="type-card request-label">Client project request</label>
      <textarea id="req" aria-required className="field request-input" aria-invalid={error !== ""} aria-describedby="req-status req-count" disabled={analyzing} value={state.request}
        placeholder={"Paste your client’s project request here...\n\nExample: I need a modern website for my bakery with a menu page and contact form..."}
        onChange={e => set(e.target.value)} />
      <div className="request-meta">
        <span id="req-status" role="status" className={problem && !analyzing ? "request-problem" : undefined}>{status}</span>
        <span id="req-count" className={result.length > 5000 ? "request-problem" : undefined}>{result.length.toLocaleString()} / 5,000</span></div>
      <span role="status" className="sr-only">{result.length > 5000 ? "Over the 5,000 character limit." : result.length >= 4500 ? "Approaching the 5,000 character limit." : ""}</span>
      <div className="request-actions">
        <button type="button" className="btn primary lg" disabled={analyzing || !result.valid} onClick={() => { setTried(true); if (result.valid) void review(); }}>{analyzing ? <><Loader2 size={16} aria-hidden className="spin" />Analyzing…</> : "Review Request"}</button>
        <button type="button" className="btn secondary lg" disabled={analyzing} onClick={() => { if (!state.request || confirm("Replace your text with the example?")) set(EXAMPLE); }}>Try an Example</button>
      </div>
    </div>
    <div className="privacy">
      <ShieldCheck size={20} aria-hidden />
      <div><h3 className="type-label">Your text stays private</h3>
        <p className="type-meta">Basic Mode processes requests locally in your browser using predefined rules. No external AI service is used. Rules can miss details, so always review the results.</p></div>
    </div>
  </section>);
}
