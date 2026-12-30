import { ChevronDown } from "lucide-react";

interface Props {
  id: string;
  title: string;
  count: number;
  description: string;
  empty: string;
  /** Status shown beside the count when there is something to show. */
  status: React.ReactNode;
  children: React.ReactNode;
}

/** A collapsible section with an item count, or a plain empty state. Open by default. */
export default function ReviewSection({ id, title, count, description, empty, status, children }: Props) {
  const heading = <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
    <h2 id={id} className="type-section">{title}</h2>
    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">{count} {count === 1 ? "item" : "items"}</span>
    {count > 0 && status}
  </div>;
  return (<section aria-labelledby={id} className="rounded-2xl border border-line bg-white shadow-sm">
    {count === 0 ? <div className="p-4 sm:p-5">{heading}<p className="mt-3 rounded-xl border border-dashed border-line bg-paper/60 p-4 text-sm text-slate-600">{empty}</p></div>
      : <details open className="group/section">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-2xl p-4 hover:bg-paper focus-visible:outline-2 focus-visible:outline-royal [&::-webkit-details-marker]:hidden sm:p-5">
          {heading}<ChevronDown size={20} aria-hidden className="shrink-0 text-slate-500 transition group-open/section:rotate-180" />
        </summary>
        <div className="enter space-y-3 border-t border-line p-3 sm:p-5">
          <p className="text-sm text-slate-600">{description}</p>{children}
        </div>
      </details>}
  </section>);
}
