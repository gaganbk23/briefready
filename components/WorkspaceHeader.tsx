import { WORKFLOW } from "./StepProgress";

export default function WorkspaceHeader({ step }: { step: number }) {
  const current = WORKFLOW[step] ?? WORKFLOW[0];
  return (<div className="workspace-header">
    {/* Only the first step relies on this heading; the other screens supply their own. */}
    {step === 0 && <div><h1 className="type-display">{current.name}</h1><p className="type-support">{current.text}</p></div>}
    <div className="workflow-progress"><span className="type-label">Step {step + 1} of {WORKFLOW.length}</span>
      <progress aria-label="Workflow position" value={step + 1} max={WORKFLOW.length} /></div>
  </div>);
}
