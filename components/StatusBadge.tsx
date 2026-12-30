import { CircleCheck, CircleDashed, TriangleAlert } from "lucide-react";
import type { DecisionStatus } from "@/types/briefready";

export const STATUS = {
  confirmed: { label: "Confirmed", badge: "badge-confirmed", edge: "border-l-green-600", Icon: CircleCheck },
  unclear: { label: "Unclear", badge: "badge-unclear", edge: "border-l-amber-500", Icon: TriangleAlert },
  missing: { label: "Missing", badge: "badge-missing", edge: "border-l-red-400", Icon: CircleDashed },
} as const;

export function Badge({ status }: { status: DecisionStatus }) {
  const { label, badge, Icon } = STATUS[status];
  return <span className={`badge ${badge}`}><Icon size={14} aria-hidden />{label}</span>;
}
