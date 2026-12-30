import type { AppState } from "@/types/briefready";
import { repairState } from "./savedData";
import { hasFreshAnalysis, restoreState } from "./workflow";

export const KEY = "briefready:v1";
const BACKUP = `${KEY}:backup`;
export const initialState: AppState = { step: 0, reached: 0, request: "", decisions: [], quotes: [], brief: "", questions: [], reply: "", proposalSets: [], reviews: [], applications: [], lastApply: null, history: [], analysis: null, projectBrief: null, addedByUs: [], checklist: [], questionEdits: [], questionDraft: null, frozenLists: [], drafting: false, copiedAt: {}, clientReplies: [], replySnapshotId: null, parsedReplies: [], replyAnalyses: [] };

export interface Loaded {
  readonly state: AppState;
  /** Shown to the user when saved data could not be fully loaded. */
  readonly notice: string;
  /** False when the damaged original could not be backed up, so it must not be overwritten. */
  readonly canSave: boolean;
}

const backupKeys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter(k => k.startsWith(BACKUP));

function backUp(raw: string): boolean {
  try {
    if (!backupKeys().some(k => localStorage.getItem(k) === raw)) localStorage.setItem(`${BACKUP}-${Date.now()}`, raw);
    return true;
  } catch { return false; }
}

export function loadSaved(): Loaded {
  let raw: string | null;
  try { raw = localStorage.getItem(KEY); } catch { return { state: initialState, notice: "", canSave: true }; }
  if (raw === null) return { state: initialState, notice: "", canSave: true };
  let state = initialState, damaged = true;
  try {
    const repaired = repairState(JSON.parse(raw), initialState);
    let analysis = repaired.state.analysis;
    try { if (analysis && !hasFreshAnalysis(repaired.state)) analysis = null; } catch { analysis = null; }
    damaged = repaired.damaged || analysis !== repaired.state.analysis;
    state = restoreState({ ...repaired.state, analysis });
  } catch { /* Unreadable: handled below. */ }
  if (!damaged) return { state, notice: "", canSave: true };
  const canSave = backUp(raw);
  return { state, canSave, notice: canSave
    ? `Some saved data was damaged and could not be loaded. The rest was kept, and a copy of the original is stored in this browser under “${BACKUP}”. Check your project before continuing.`
    : "Some saved data was damaged and could not be backed up. Nothing will be saved, so the original stays untouched. Choose Clear Data to start again." };
}
export const load = (): AppState => loadSaved().state;
export function save(s: AppState): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}
export function clear() { try { [KEY, ...backupKeys()].forEach(k => localStorage.removeItem(k)); } catch {} }
