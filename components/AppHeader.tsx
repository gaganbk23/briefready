import { FileCheck2, Lock, Trash2 } from "lucide-react";
export default function AppHeader({ onClear }: { onClear: () => void }) {
  return (<header className="app-header"><div className="app-header-inner">
    <div className="brand"><span className="brand-mark"><FileCheck2 size={20} aria-hidden /></span>
      <div><b className="type-card block">BriefReady</b><span className="type-meta block">Client Brief Workspace</span></div></div>
    <div className="header-actions">
      <span className="chip chip-mode">Basic Mode</span>
      <span className="chip" title="Your text is processed and saved only in this browser."><Lock size={14} aria-hidden /><span className="chip-long">Saved only in this browser</span><span className="chip-short">Local</span></span>
      <button type="button" className="btn sm" onClick={onClear}><Trash2 size={16} aria-hidden />Clear Data</button>
    </div>
  </div></header>);
}
