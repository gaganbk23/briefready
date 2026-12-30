import { useMemo, useState } from "react";
import { Loader2, Lock, Search } from "lucide-react";
import { isOutdated, replySnapshot, saveReply } from "@/lib/clientReply";
import { analyzeReply } from "@/lib/analyzeReply";
import { generateProjectBrief } from "@/lib/projectBrief";
import { generateProposedChanges } from "@/lib/proposals";
import { exportQuestionsAsText } from "@/lib/copyQuestions";
import { EXAMPLE_REPLY } from "@/lib/constants";
import type { Brief } from "@/lib/useBrief";
import { currentAnalysis } from "@/lib/workflow";
import ParsedReplyPreview from "./ParsedReplyPreview";
import ReplyAnalysisPreview from "./ReplyAnalysisPreview";

const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { dateStyle: "long" });

export default function ClientReplyStep({ state, update, saved }: Brief) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lists = Array.isArray(state.frozenLists) ? state.frozenLists : [];
  const replies = Array.isArray(state.clientReplies) ? state.clientReplies : [];
  const copiedAt = state.copiedAt ?? {};
  const list = replySnapshot(lists, copiedAt, state.replySnapshotId);
  const analysis = currentAnalysis(state);
  const outdated = useMemo(() => !!list && !!analysis && isOutdated(list, analysis), [list?.id, analysis]);
  const stored = replies.find(r => r.snapshotId === (list?.id ?? null));
  const type = (reply: string) => { setError(""); update({ reply, replySnapshotId: list?.id ?? null }); };
  const review = () => {
    const result = saveReply(replies, state.reply, list?.id ?? null);
    setError(result.error ?? "");
    if (result.error) return;
    const reply = result.replies.find(r => r.snapshotId === (list?.id ?? null))!;
    // Matched only against the list the saved reply names, never the current draft.
    const frozen = lists.find(l => l.id === reply.snapshotId);
    const found = analyzeReply(reply, frozen, analysis);
    const proposalSets = Array.isArray(state.proposalSets) ? state.proposalSets : [];
    let proposed = proposalSets;
    if (analysis && found.requestRef) {
      // Suggestions compare with the request as analysed, not with applied replies.
      const current = generateProjectBrief(analysis);
      proposed = [...proposalSets.filter(p => p.replyId !== reply.id), { replyId: reply.id, replyUpdatedAt: reply.updatedAt, requestRef: found.requestRef,
        ...generateProposedChanges(analysis, current, found.numberedAnswers, found, frozen, reply.text) }];
    }
    update({ clientReplies: result.replies, replySnapshotId: reply.snapshotId,
      parsedReplies: [...parsedReplies.filter(p => p.replyId !== reply.id), found.numberedAnswers],
      replyAnalyses: [...replyAnalyses.filter(a => a.replyId !== reply.id), found], proposalSets: proposed });
  };
  // Processing waits one tick so the busy state can be seen.
  const run = () => {
    setBusy(true); setError("");
    setTimeout(() => {
      try { review(); } catch { setError("The reply could not be processed. Nothing was changed."); }
      finally { setBusy(false); }
    }, 0);
  };
  const parsedReplies = Array.isArray(state.parsedReplies) ? state.parsedReplies : [];
  // Shown only while it describes exactly the saved text that is in the box.
  const parsed = stored && stored.text === state.reply
    ? parsedReplies.find(p => p.replyId === stored.id && p.replyUpdatedAt === stored.updatedAt) : undefined;
  const replyAnalyses = Array.isArray(state.replyAnalyses) ? state.replyAnalyses : [];
  const requestRef = useMemo(() => analysis ? generateProjectBrief(analysis).requestRef : null, [analysis]);
  // A comparison made against an earlier version of the request is not shown.
  const compared = parsed ? replyAnalyses.find(a => a.replyId === parsed.replyId && a.replyUpdatedAt === parsed.replyUpdatedAt && a.requestRef === requestRef) : undefined;
  const status = !stored ? "" : stored.text !== state.reply ? "The box differs from your saved reply. Select Review Reply to save the change."
    : saved ? `Reply saved ${date(stored.updatedAt)}. Nothing has been applied, and your brief is unchanged.` : "";

  const replyState = !stored ? "Not reviewed" : stored.text !== state.reply ? "Unsaved changes" : "Saved and reviewed";
  const blank = !state.reply.trim();

  return (<section className="enter brief-screen">
    <header className="brief-intro">
      <p className="eyebrow">Step 05</p>
      <h1 className="type-display">Review your client’s reply</h1>
      <p className="type-support">Understand your client’s answers, additional requirements and proposed changes before updating the project brief.</p>
      <p className="brief-facts"><span className={`badge ${replyState === "Saved and reviewed" ? "badge-confirmed" : "badge-unclear"}`}>{replyState}</span>
        <span>{list ? `Question list version ${list.version}` : "No question list"}</span>
        {stored && <span>Last updated {new Date(stored.updatedAt).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" })}</span>}</p>
    </header>
    {list ? <div className="card reference">
      <div className="doc-heading"><h2 className="type-card">Questions previously sent</h2>
        <span className={`badge ${outdated ? "badge-unclear" : "badge-confirmed"}`}><Lock size={12} aria-hidden />{outdated ? "Outdated" : "Frozen"}</span></div>
      <p className="type-meta">{list.questions.length} {list.questions.length === 1 ? "question" : "questions"} · Version {list.version} · Finalized {date(list.createdAt)}</p>
      {lists.length > 1 && <label className="type-label block">Which question list is this reply for?
        <select className="field" value={list.id} disabled={busy} onChange={e => { setError(""); update({ replySnapshotId: e.target.value }); }}>
          {lists.map(l => <option key={l.id} value={l.id}>Version {l.version}{copiedAt[l.id] ? ", copied" : ", not copied"}</option>)}</select></label>}
      {!copiedAt[list.id] && <p className="notice">This list has not been recorded as copied. Check it is the one your client received.</p>}
      {outdated && <p role="alert" className="notice">The request or its analysis has changed since this list was made. Your reply is kept and still refers to these questions.</p>}
      <details><summary className="summary-link">Questions and choices sent</summary>
        <pre className="sent-questions">{exportQuestionsAsText(list)}</pre></details>
    </div> : <p role="alert" className="notice">There is no finalized question list, so numbered answers such as 1B cannot be reliably matched. Go back to Client questions to copy or finalize one.</p>}
    <div className="card reply-card">
      <h2 className="type-section">Client’s response</h2>
      <label htmlFor="reply" className="type-label">Paste client’s reply</label>
      <p id="reply-help" className="type-meta">Paste the whole message. It is kept exactly as written and stays in this browser.</p>
      <textarea id="reply" aria-required aria-describedby={error ? "reply-help reply-count reply-error" : "reply-help reply-count"} aria-invalid={!!error} disabled={busy} className="field request-input" value={state.reply} onChange={e => type(e.target.value)}
        placeholder={"Paste your client’s response here...\n\nExample: 1B, 2A, 3C. Also, we would now like to include online payments."} />
      <p id="reply-count" className="type-meta reply-count">{state.reply.length.toLocaleString("en-GB")} characters</p>
      {state.reply === EXAMPLE_REPLY && <p className="notice">Sample data: a fictional reply, not from your client.</p>}
      {blank && <p className="type-meta">The reply cannot be empty. Paste it to enable Review Reply.</p>}
      <div className="doc-actions">
        <button type="button" className="btn primary lg" disabled={blank || busy} onClick={run}>{busy ? <><Loader2 size={16} aria-hidden className="spin" />Reviewing…</> : <><Search size={16} aria-hidden />Review Reply</>}</button>
        <button type="button" className="btn" disabled={!state.reply || busy} onClick={() => { if (window.confirm("Clear the reply box? A reply you already saved is kept.")) type(""); }}>Clear Reply</button>
        <button type="button" className="btn secondary" disabled={busy} onClick={() => { if (!state.reply || window.confirm("Replace the text in the box with sample data?")) type(EXAMPLE_REPLY); }}>Try an Example Reply</button>
      </div>
      {error && <p id="reply-error" role="alert" className="error">{error}</p>}
      {!saved && <p role="alert" className="error">Could not save to this browser. The reply will be lost on refresh.</p>}
      <p role="status" className="type-label">{busy ? "Reviewing your reply…" : status}</p>
    </div>
    {parsed && <ParsedReplyPreview result={parsed} list={lists.find(l => l.id === parsed.snapshotId)} hideFreeText={!!compared} />}
    {compared && <ReplyAnalysisPreview result={compared} analysis={analysis} />}
    {parsed && !compared && <p className="notice">Select Review Reply to compare this reply with your current request.</p>}
  </section>);
}
