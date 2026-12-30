import { analysisIssues, analyzeRequest, AnalysisError } from "./analyzeRequest";
import { buildBrief } from "./apply";
import { validateRequest } from "./request";
import type { AnalysisResult, AppState } from "@/types/briefready";

/** True only when the saved analysis was made from exactly the current request and still passes every check. */
export function hasFreshAnalysis(state: Pick<AppState, "request" | "analysis">): boolean {
  return state.analysis != null && state.analysis.request === state.request && analysisIssues(state.analysis).length === 0;
}

/** The analysis if it matches the current request, otherwise null. Never returns an outdated result. */
export const currentAnalysis = (state: Pick<AppState, "request" | "analysis">): AnalysisResult | null =>
  hasFreshAnalysis(state) ? state.analysis : null;

/** Editing the request discards the old analysis and the progress that depended on it. */
export function changeRequest(state: AppState, request: string): AppState {
  if (request === state.request) return state;
  return { ...state, request, analysis: null, projectBrief: null, reached: 0 };
}

export interface ReviewOutcome { readonly state: AppState; readonly error?: string }

/** The Review Request action: validate, analyse locally, save the result in state, move to Step 2. */
export function reviewRequest(state: AppState, analyze: typeof analyzeRequest = analyzeRequest): ReviewOutcome {
  const validation = validateRequest(state.request);
  if (!validation.valid) return { state, error: validation.message };
  try {
    const analysis = analyze(state.request);
    return { state: { ...state, analysis, projectBrief: null, step: 1, reached: Math.max(state.reached, 1) } };
  } catch (error) {
    const message = error instanceof AnalysisError ? error.message : "The analysis could not be completed. Your request was not changed.";
    return { state: { ...state, analysis: null, projectBrief: null }, error: message };
  }
}

/** Cleans up saved data: drops an outdated or damaged analysis, and any step that needs one. */
export function restoreState(saved: AppState): AppState {
  const analysis = saved.analysis != null && hasFreshAnalysis(saved) ? saved.analysis : null;
  if (analysis) /* Regenerated, so an edited or outdated stored brief is never trusted. */
  if (analysis) return { ...saved, step: Math.min(saved.step, LAST_OPEN_STEP), analysis, projectBrief: saved.projectBrief || saved.step === 2 ? buildBrief(analysis, saved.applications) : null };
  return { ...saved, analysis: null, projectBrief: null, step: 0, reached: 0 };
}

/** Review Changes, the last step. */
export const LAST_OPEN_STEP = 5;

/** Wizard navigation. Opening the Project Brief (step index 2) generates it from the current analysis. */
export function openStep(state: AppState, step: number): AppState {
  if (step < 0 || step > LAST_OPEN_STEP || step > state.reached + 1) return state;
  if (step > 0 && !(validateRequest(state.request).valid && hasFreshAnalysis(state))) return state;
  const next = { ...state, step, reached: Math.max(state.reached, step) };
  if (step !== 2) return next;
  try { return { ...next, projectBrief: buildBrief(state.analysis!, state.applications) }; }
  catch { return { ...next, projectBrief: null }; }
}
