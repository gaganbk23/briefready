import { TriangleAlert } from "lucide-react";
import { DECISION_CATEGORIES } from "@/lib/constants";
import type { AnalysisResult, ReplyAnalysisResult, ReplyRequirement } from "@/types/briefready";

const label = (id: string) => DECISION_CATEGORIES.find(c => c.id === id)?.label ?? id;
const card = "finding";

function Finding({ item, analysis }: { item: ReplyRequirement; analysis: AnalysisResult | null }) {
  const related = analysis?.requirements.filter(r => item.relatedRequirementIds.includes(r.id)) ?? [];
  return (<li className={card}>
    <p className="flex flex-wrap items-center gap-2"><strong>{label(item.decisionId)}</strong>
      {item.type === "exclusion" && <span className="rounded-full border border-slate-300 px-2 text-xs font-bold">Exclusion</span>}</p>
    <p className="quote-block">Client’s reply: “{item.evidence[0].text}” <span className="text-xs text-slate-500">(characters {item.evidence[0].start}–{item.evidence[0].end})</span></p>
    {related.map(r => <p key={r.id} className="whitespace-pre-wrap text-slate-600">Original request{r.type === "exclusion" ? " (ruled out)" : ""}: “{r.evidence[0].text}”</p>)}
    <p>{item.note}</p>
  </li>);
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (<details open className="group-block"><summary><h3 className="type-card">{title}</h3><span className="type-meta">{count || "None found"}</span></summary>
    {count > 0 && <ul className="space-y-2">{children}</ul>}</details>);
}

/** Read-only. There is no accept or reject yet, and the brief is not touched. */
export default function ReplyAnalysisPreview({ result, analysis }: { result: ReplyAnalysisResult; analysis: AnalysisResult | null }) {
  const findings = (title: string, items: readonly ReplyRequirement[]) =>
    <Section title={title} count={items.length}>{items.map(i => <Finding key={i.id} item={i} analysis={analysis} />)}</Section>;
  return (<section aria-labelledby="analysis-title" className="card space-y-4 break-words">
    <div><h2 id="analysis-title" className="type-section">Other points in the reply</h2>
      <p className="text-sm text-slate-600">Found by simple rules, so read the reply yourself too. These are possible changes, not agreements, and your project brief is unchanged.</p></div>
    {result.warnings.map(w => <p key={w} role="alert" className="text-sm text-amber-800">{w}</p>)}
    {findings("Additional requirements", result.newRequirements)}
    {findings("Proposed changes", result.changes)}
    {findings("New exclusions", result.newExclusions)}
    {findings("Reaffirmed requirements", result.reaffirmed)}
    <Section title="Conflicts" count={result.conflicts.length}>{result.conflicts.map(c => <li key={c.id} className="finding conflict">
      <p><TriangleAlert size={14} aria-hidden className="mr-1 inline" /><strong>Conflict: {label(c.decisionId)}.</strong> {c.explanation}</p>
      {c.originalEvidence.map(q => <p key={q.id} className="whitespace-pre-wrap">Original request: “{q.text}”</p>)}
      <ul className="space-y-2">{c.replyRequirements.map(i => <li key={i.id} className="whitespace-pre-wrap">Client’s reply{i.type === "exclusion" ? " (ruled out)" : ""}: “{i.evidence[0].text}”</li>)}</ul>
    </li>)}</Section>
    {findings("Unclear responses", result.uncertain)}
    <Section title="Unrecognized text" count={result.unclassified.length}>{result.unclassified.map(u => <li key={u.start} className="rounded-xl border border-dashed border-line p-3 text-sm">
      <p className="whitespace-pre-wrap">{u.text}</p><p className="text-xs text-slate-500">{u.reason} (characters {u.start}–{u.end})</p></li>)}</Section>
  </section>);
}
