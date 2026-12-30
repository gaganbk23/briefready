import { useState } from "react";
import { Check, ChevronDown, ClipboardCheck, FileText, GitCompare, MessageCircleQuestion, MessageSquareText, Search } from "lucide-react";

export const WORKFLOW = [
  { name: "Client Request", Icon: MessageSquareText, text: "Paste what your client asked for, in their own words." },
  { name: "Evidence Review", Icon: Search, text: "Review what your client confirmed and identify what needs clarification." },
  { name: "Project Brief", Icon: FileText, text: "Check the agreed brief and track your deliverables." },
  { name: "Client Questions", Icon: MessageCircleQuestion, text: "Prepare the questions that close the open decisions." },
  { name: "Client Reply", Icon: ClipboardCheck, text: "Add your client’s answer and see what it says." },
  { name: "Review Changes", Icon: GitCompare, text: "Decide which suggested changes to accept and apply." },
] as const;

/** The workflow sidebar. On small screens the same list opens from the current-step button. */
export default function StepProgress({ step, reached, valid, go }: { step: number; reached: number; valid: boolean; go: (n: number) => void }) {
  const [open, setOpen] = useState(false);
  return (<nav aria-label="Workflow" className="sidebar" onKeyDown={e => { if (e.key === "Escape" && open) { setOpen(false); e.currentTarget.querySelector<HTMLElement>(".step-toggle")?.focus(); } }}>
    <button type="button" className="step-toggle" aria-expanded={open} aria-controls="workflow-steps" onClick={() => setOpen(!open)}>
      <span>Step {step + 1} of {WORKFLOW.length}: {WORKFLOW[step]?.name}</span><ChevronDown size={18} aria-hidden /></button>
    <ol id="workflow-steps" className={open ? "steps open" : "steps"}>{WORKFLOW.map(({ name, Icon }, i) => {
      const current = i === step, done = !current && i < reached, enabled = i === 0 || (valid && i <= reached);
      const state = current ? "current" : done ? "completed" : "upcoming";
      return (<li key={name}><button type="button" className={`step step-${state}`} disabled={!enabled && !current} aria-current={current ? "step" : undefined}
        onClick={() => { setOpen(false); go(i); }}>
        <span className="step-mark">{done ? <Check size={16} aria-hidden /> : <Icon size={16} aria-hidden />}</span>
        <span className="step-text"><span className="step-name">{String(i + 1).padStart(2, "0")} {name}</span>
          <span className="step-state">{current ? "Current" : done ? "Completed" : "Upcoming"}</span></span></button></li>);
    })}</ol></nav>);
}
