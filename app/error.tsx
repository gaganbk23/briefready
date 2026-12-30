"use client";
import { clear } from "@/lib/storage";

/** Last resort if a screen cannot be drawn. Nothing is removed unless the user confirms. */
export default function ErrorScreen({ reset }: { reset: () => void }) {
  return (<main className="shell"><div role="alert" className="card space-y-3">
    <h1 className="type-section">This screen could not be shown</h1>
    <p className="type-support">Your saved work has not been removed. Try again first. If this keeps happening, you can clear the data saved in this browser.</p>
    <div className="doc-actions"><button type="button" className="btn primary" onClick={reset}>Try again</button>
      <button type="button" className="btn" onClick={() => { if (window.confirm("Clear all saved project data? This cannot be undone.")) { clear(); window.location.reload(); } }}>Clear saved data</button></div>
  </div></main>);
}
