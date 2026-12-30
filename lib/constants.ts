import type { DecisionId } from "@/types/briefready";
export const STEPS = ["Request","Evidence review","Project brief","Client questions","Client reply","Review changes"];
/** The 12 fixed decisions, in display order. Do not add, remove or rename. */
export const DECISION_CATEGORIES = [
  { id: "goal", label: "Goal" },
  { id: "audience", label: "Audience" },
  { id: "deliverables", label: "Deliverables" },
  { id: "pages_features", label: "Pages and features" },
  { id: "content", label: "Content" },
  { id: "design", label: "Design" },
  { id: "devices", label: "Devices" },
  { id: "deadline", label: "Deadline" },
  { id: "budget", label: "Budget" },
  { id: "responsibilities", label: "Responsibilities" },
  { id: "definition_of_done", label: "Definition of done" },
  { id: "maintenance", label: "Maintenance" },
] as const;
export const DECISION_IDS: readonly DecisionId[] = DECISION_CATEGORIES.map(c => c.id);
export const DECISIONS = DECISION_CATEGORIES.map(c => c.label);
export const LIMIT = 5000;
export const MIN_LENGTH = 20;
export const EXAMPLE = "Hi! We need a new website for our bakery. It should look modern and work on phones. We want a menu page and a way for people to order cakes. Can you have it ready before the festive season? Budget is flexible but not huge.";
export const EXAMPLE_REPLY = "1B, 2A. We would also like a newsletter signup. Actually, we no longer need online payments.";
