import type { RequirementItem } from "@/types/briefready";
import { detectAudience } from "./audience";
import { detectBudget } from "./budget";
import { detectDeliverables } from "./deliverables";
import { detectContent } from "./content";
import { detectDefinitionOfDone } from "./definitionOfDone";
import { detectMaintenance } from "./maintenance";
import { detectDeadline } from "./deadline";
import { detectDesign } from "./design";
import { detectDevices } from "./devices";
import { detectGoals } from "./goal";
import { detectPagesAndFeatures } from "./pagesFeatures";
import { detectResponsibilities } from "./responsibilities";

export { detectDefinitionOfDone, detectMaintenance, detectAudience, detectBudget, detectContent, detectDeadline, detectDeliverables, detectDesign, detectDevices, detectGoals, detectPagesAndFeatures, detectResponsibilities };

/**
 * Candidates for the twelve decisions. The result can be passed to
 * `createAnalysisResult` as `requirements`.
 */
export const detectRequirements = (request: string): RequirementItem[] =>
  [...detectGoals(request), ...detectAudience(request), ...detectDeliverables(request),
   ...detectPagesAndFeatures(request), ...detectContent(request),
   ...detectDesign(request), ...detectDevices(request), ...detectDeadline(request),
   ...detectBudget(request), ...detectResponsibilities(request),
   ...detectDefinitionOfDone(request), ...detectMaintenance(request)];
