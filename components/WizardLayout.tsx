"use client";
import { useEffect, useRef, type ComponentType } from "react";
import { useBrief, type Brief } from "@/lib/useBrief";
import AppHeader from "./AppHeader";
import AppFooter from "./AppFooter";
import StepProgress, { WORKFLOW } from "./StepProgress";
import WorkspaceHeader from "./WorkspaceHeader";
import StepNavigation from "./StepNavigation";
import RequestStep from "./RequestStep";
import EvidenceReviewStep from "./EvidenceReviewStep";
import ProjectBriefStep from "./ProjectBriefStep";
import ClientQuestionsStep from "./ClientQuestionsStep";
import ClientReplyStep from "./ClientReplyStep";
import ReviewChangesStep from "./ReviewChangesStep";
const SCREENS: ComponentType<Brief>[] = [RequestStep, EvidenceReviewStep, ProjectBriefStep, ClientQuestionsStep, ClientReplyStep, ReviewChangesStep];
export default function WizardLayout() {
  const brief = useBrief();
  const dialog = useRef<HTMLDialogElement>(null);
  const Current = SCREENS[brief.state.step] ?? RequestStep;
  // After a step change, move focus to the new screen's heading so it is announced.
  const shownStep = useRef<number | null>(null);
  useEffect(() => {
    if (!brief.ready) return;
    const step = brief.state.step, previous = shownStep.current;
    shownStep.current = step;
    document.title = `${WORKFLOW[step]?.name ?? "Workspace"} – BriefReady`;
    if (previous === null || previous === step) return;
    const heading = document.querySelector<HTMLElement>("main h1");
    if (heading) { heading.tabIndex = -1; heading.focus(); }
  }, [brief.ready, brief.state.step]);
  return (<>
    <a href="#main" className="skip-link">Skip to main content</a>
    <AppHeader onClear={() => dialog.current?.showModal()} />
    {brief.ready ? <div className="shell">
      <StepProgress {...brief.state} valid={brief.canProceed} go={brief.go} />
      <main id="main" tabIndex={-1} className="workspace"><WorkspaceHeader step={brief.state.step} />{brief.storageNotice && <p role="alert" className="notice">{brief.storageNotice}</p>}<Current {...brief} /><StepNavigation step={brief.state.step} valid={brief.canProceed} go={brief.go} /></main>
    </div> : <main id="main" className="shell"><p role="status">Loading your saved work…</p></main>}
    <AppFooter />
    <dialog ref={dialog} aria-labelledby="clear-title" aria-describedby="clear-text" className="card m-auto max-w-md backdrop:bg-navy/60">
      <h2 id="clear-title" className="type-section">Clear saved data?</h2>
      <p id="clear-text" className="type-support my-3">This removes the project information saved in this browser: your request, brief, notes, questions, replies, review decisions, change history and checklist. It cannot be undone.</p>
      <form method="dialog" className="flex justify-end gap-3"><button className="btn" autoFocus>Cancel</button><button className="btn border-red-700 text-red-700" onClick={brief.reset}>Clear Data</button></form></dialog>
  </>);
}
