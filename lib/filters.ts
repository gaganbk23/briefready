import type { DecisionCardView } from "./evidenceView";
import type { DecisionStatus } from "@/types/briefready";

export type DecisionFilter = "all" | DecisionStatus;
export const FILTERS: readonly { readonly id: DecisionFilter; readonly label: string }[] = [
  { id: "all", label: "All" }, { id: "confirmed", label: "Confirmed" }, { id: "unclear", label: "Unclear" }, { id: "missing", label: "Missing" },
];
/** Display only: returns matching cards in their original order and changes nothing. */
export const filterCards = (cards: readonly DecisionCardView[], filter: DecisionFilter) =>
  filter === "all" ? cards : cards.filter(card => card.status === filter);
