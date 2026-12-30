"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { clear, initialState, KEY, loadSaved, save } from "./storage";
import type { AppState } from "@/types/briefready";
import { validateRequest } from "./request";
import { changeRequest, hasFreshAnalysis, openStep, restoreState, reviewRequest } from "./workflow";
export function useBrief() {
  const [state, setState] = useState<AppState>(initialState);
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState("");
  const latest = useRef(state);
  latest.current = state;
  const [storageNotice, setStorageNotice] = useState("");
  const canSave = useRef(true);
  /** State just read from another tab. It is already saved, so writing it back is skipped. */
  const external = useRef<AppState | null>(null);
  useEffect(() => {
    const loaded = loadSaved();
    canSave.current = loaded.canSave;
    setStorageNotice(loaded.notice);
    setState(loaded.state);
    setReady(true);
    // Another tab changed the project: follow it, so this tab cannot overwrite newer work with old.
    const follow = (event: StorageEvent) => {
      if (event.key !== KEY && event.key !== null) return;
      let next = initialState;
      if (event.newValue === null) { canSave.current = true; setStorageNotice(""); }
      else {
        const read = loadSaved(), theirs = read.state;
        // Damaged data from the other tab is backed up and reported, just as it is on first load.
        canSave.current = read.canSave;
        setStorageNotice(read.notice);
        next = restoreState({ ...theirs, step: Math.min(latest.current.step, theirs.reached) });
      }
      external.current = next;
      setState(next);
    };
    window.addEventListener("storage", follow);
    return () => window.removeEventListener("storage", follow);
  }, []);
  useEffect(() => { if (ready && state !== external.current) setSaved(canSave.current && save(state)); }, [state, ready]);
  const valid = validateRequest(state.request).valid;
  const fresh = useMemo(() => hasFreshAnalysis(state), [state.request, state.analysis]);
  /** Later steps need a valid request and an analysis of exactly that request. */
  const canProceed = valid && fresh;
  const update = (p: Partial<AppState>) => {
    if (p.request !== undefined) setAnalysisError("");
    setState(s => {
      const { request, ...rest } = p;
      return { ...(request === undefined ? s : changeRequest(s, request)), ...rest };
    });
  };
  const go = (step: number) => setState(s => openStep(s, step));
  /** Review Request: runs the local analysis (after a paint, so the loading state shows) and goes to Step 2. */
  const review = async () => {
    if (analyzing) return;
    setAnalysisError("");
    setAnalyzing(true);
    await new Promise(resolve => setTimeout(resolve, 0));
    try {
      const outcome = reviewRequest(latest.current);
      setState(outcome.state);
      if (outcome.error) setAnalysisError(outcome.error);
    } finally { setAnalyzing(false); }
  };
  const reset = () => { clear(); canSave.current = true; setStorageNotice(""); setState(initialState); setAnalysisError(""); };
  return { state, ready, saved, storageNotice, valid, fresh, canProceed, analyzing, analysisError, update, go, review, reset };
}
export type Brief = ReturnType<typeof useBrief>;
