import { ArrowLeft, ArrowRight } from "lucide-react";
export default function StepNavigation({ step, valid, go }: { step: number; valid: boolean; go: (n: number) => void }) {
  const review = step === 1; // Evidence Review: equal-sized buttons with direction icons.
  const size = review ? "min-h-12 sm:w-64" : "min-h-11";
  return (<nav aria-label="Previous and next step" className={review ? "flex flex-col-reverse gap-3 sm:flex-row sm:justify-between" : "flex flex-wrap justify-between gap-y-2"}>
    <button className={`btn ${size}`} disabled={step === 0} onClick={() => go(step - 1)}>{review && <ArrowLeft size={16} aria-hidden />}{review ? "Previous: Request" : "Previous"}</button>
    <button className={`btn primary ${size}`} disabled={step >= 5 || !valid} aria-describedby={!valid && step < 5 ? "next-blocked" : undefined} onClick={() => go(step + 1)}>{review ? <>Continue to Project Brief<ArrowRight size={16} aria-hidden className="shrink-0" /></> : step === 4 ? "Continue to Changes" : "Continue"}</button>{!valid && step < 5 && <span id="next-blocked" className="sr-only">Finish this step to continue.</span>}</nav>);
}
