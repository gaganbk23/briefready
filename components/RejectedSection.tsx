import { Ban } from "lucide-react";
import type { RejectedView } from "@/lib/evidenceView";
import ReviewSection from "./ReviewSection";

export default function RejectedSection({ rejected }: { rejected: readonly RejectedView[] }) {
  return (<ReviewSection id="rejected" title="Rejected suggestions" count={rejected.length}
    status={<span className="rounded-full border border-slate-400 px-2.5 py-0.5 text-xs font-bold text-slate-700">Not accepted</span>}
    description="These suggestions could not be verified against your client’s original request. They have been excluded from the project brief."
    empty="No unsupported suggestions were detected.">
      <ul className="space-y-3">{rejected.map(item => (<li key={item.id} className="rounded-2xl border-2 border-dashed border-slate-400 bg-slate-100 p-4">
        <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700"><Ban size={14} aria-hidden />Rejected: not an accepted requirement</p>
        <p className="mt-2 break-words font-semibold">{item.text}</p>
        <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          {item.label && <><dt className="font-semibold text-slate-600">Decision category</dt><dd>{item.label}</dd></>}
          <dt className="font-semibold text-slate-600">Reason for rejection</dt><dd className="break-words">{item.reason}</dd>
          <dt className="font-semibold text-slate-600">Verification status</dt><dd>Not verified</dd>
        </dl>
      </li>))}</ul>
  </ReviewSection>);
}
