import type { DECISION_CATEGORIES } from "@/lib/constants";

export type DecisionId = (typeof DECISION_CATEGORIES)[number]["id"];
export type DecisionStatus = "confirmed" | "unclear" | "missing";
export type RequirementStatus = DecisionStatus;
/** An "exclusion" is something the client ruled out ("We do not need online payments"). */
export type RequirementType = "requirement" | "exclusion";
export type EvidenceSource = "request" | "reply";
export type NonEmptyArray<T> = readonly [T, ...T[]];

/**
 * `start` is inclusive and `end` is exclusive. Both index the untouched source
 * string, so `sourceText.slice(start, end) === text`.
 */
export interface EvidenceQuote {
  readonly id: string;
  readonly requirementId: string;
  readonly source: EvidenceSource;
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

/** Structured facts quoted or derived from the evidence. Set only by some detectors. */
export interface RequirementDetails {
  /** Budget: the amount exactly as written. */
  readonly amount?: string;
  /** Responsibilities: absent when the request does not say who. */
  readonly party?: "client" | "provider" | "shared" | "third_party";
  /** Responsibilities: the task in the client's words. */
  readonly task?: string;
  /** Maintenance: exact wording of the period and how often. */
  readonly duration?: string;
  readonly frequency?: string;
}

interface RequirementBase {
  readonly id: string;
  readonly decisionId: DecisionId;
  readonly type: RequirementType;
  /** The original quotation(s) and their positions. */
  readonly evidence: NonEmptyArray<EvidenceQuote>;
  /** Explanation or warning. */
  readonly explanation?: string;
  readonly details?: RequirementDetails;
}
export interface ConfirmedRequirement extends RequirementBase {
  readonly status: "confirmed";
  readonly conflictsWith?: never;
}
export interface UnclearRequirement extends RequirementBase {
  readonly status: "unclear";
  /** IDs of requirements that contradict this one. */
  readonly conflictsWith?: readonly string[];
}
/** There is no "missing" item: nothing is extracted when the client said nothing. */
export type RequirementItem = ConfirmedRequirement | UnclearRequirement;

export type DecisionReview<Id extends DecisionId = DecisionId> = {
  readonly decisionId: Id;
  readonly explanation?: string;
} & (
  | { readonly status: "missing"; readonly requirements: readonly []; readonly evidence: readonly [] }
  | { readonly status: "confirmed"; readonly requirements: NonEmptyArray<ConfirmedRequirement>; readonly evidence: NonEmptyArray<EvidenceQuote> }
  | { readonly status: "unclear"; readonly requirements: NonEmptyArray<RequirementItem>; readonly evidence: NonEmptyArray<EvidenceQuote> }
);
/** Exactly one review per decision. */
export type DecisionReviews = { readonly [Id in DecisionId]: DecisionReview<Id> };

/** Kept apart from requirements: it has no status or evidence. */
export interface RejectedSuggestion {
  readonly id: string;
  readonly decisionId: DecisionId;
  readonly suggestion: string;
  readonly reason?: string;
}

export interface CompletenessSummary {
  readonly confirmed: number;
  readonly unclear: number;
  readonly missing: number;
  readonly total: (typeof DECISION_CATEGORIES)["length"];
}

/** Requirements that contradict each other. Every side's quotation is kept. */
export interface ConflictGroup {
  readonly decisionId: DecisionId;
  readonly requirementIds: readonly string[];
  readonly evidence: readonly EvidenceQuote[];
}

export interface AnalysisResult {
  /** The client request exactly as analysed. */
  readonly request: string;
  readonly decisions: DecisionReviews;
  readonly requirements: readonly RequirementItem[];
  readonly evidence: readonly EvidenceQuote[];
  /** Views derived from `requirements` and `decisions`; nothing is removed from them. */
  readonly exclusions: readonly RequirementItem[];
  readonly unclearRequirements: readonly RequirementItem[];
  readonly missingDecisions: readonly DecisionId[];
  readonly conflicts: readonly ConflictGroup[];
  readonly rejectedSuggestions: readonly RejectedSuggestion[];
  readonly completeness: CompletenessSummary;
  /** ISO 8601 timestamp. */
  readonly createdAt: string;
}

export interface AppState {
  step: number; reached: number; request: string; decisions: DecisionReview[]; quotes: EvidenceQuote[];
  brief: string; questions: string[]; reply: string;
  /** Suggestions awaiting review, one set per reply. None of them is part of the brief. */
  proposalSets?: readonly ProposalSet[];
  /** Freelancer decisions on suggestions. Never applied to the brief here. */
  reviews?: readonly ProposalReview[];
  /** Append-only audit trail of review decisions. */
  history: readonly ChangeHistoryEntry[];
  applications?: readonly AppliedChange[];
  lastApply?: { readonly count: number; readonly skipped: readonly string[];
    readonly checklist?: { added: number; updated: number; archived: number; failures: readonly string[] } | null } | null;
  /** Result of the local analysis. Only valid while `analysis.request === request`. */
  analysis: AnalysisResult | null;
  /** Generated from `analysis`; cleared whenever it changes. */
  projectBrief?: ProjectBrief | null;
  /** Kept apart from the generated brief so regeneration cannot overwrite it. */
  addedByUs?: readonly BriefNote[];
  /** Freelancer's finished tasks. Kept apart from requirements. */
  checklist?: readonly ChecklistCompletion[];
  questionEdits?: readonly QuestionEdit[];
  questionDraft?: QuestionDraft | null;
  /** Finalized lists, oldest first. Only ever appended to. */
  frozenLists?: readonly FrozenQuestionList[];
  /** True while a new list is being prepared after one was finalized. */
  drafting?: boolean;
  /** When each finalized list was first copied, by snapshot ID. Kept outside the snapshot. */
  copiedAt?: Readonly<Record<string, string>>;
  /** Saved raw replies, one per question list. `reply` holds the text still in the box. */
  clientReplies?: readonly ClientReply[];
  replySnapshotId?: string | null;
  /** One parsed preview per saved reply. Never applied to the brief. */
  parsedReplies?: readonly ParsedReplyResult[];
  /** One free-text analysis per saved reply. Proposals only; never part of the brief. */
  replyAnalyses?: readonly ReplyAnalysisResult[];
}

export interface ChecklistCompletion {
  readonly requirementId: string;
  readonly decisionId: DecisionId;
  /** The client's wording when the task was completed. */
  readonly quotation: string;
  readonly completedAt: string;
}
export interface ChecklistItem {
  /** Set on items created from an applied client reply. */
  readonly fromReply?: boolean;
  readonly appliedId?: string;
  readonly proposalId?: string;
  /** The wording this item replaced. */
  readonly previous?: string | null;
  readonly id: string;
  readonly requirementId: string;
  readonly decisionId: DecisionId;
  readonly requirement: string;
  readonly quotation: string;
  readonly requestRef: string;
  readonly evidence: readonly EvidenceQuote[];
  readonly completed: boolean;
  readonly needsReview: boolean;
}

export interface BriefEntry {
  readonly requirementId: string;
  readonly decisionId: DecisionId;
  readonly type: RequirementType;
  /** Reference to the source request; positions in `evidence` index into it. */
  readonly requestRef: string;
  readonly evidence: readonly EvidenceQuote[];
  /** Set only on entries still to be confirmed. */
  readonly reason?: string;
  /** Numbered answers behind an entry taken from a client reply. */
  readonly picked?: readonly AnswerReference[];
  /** Later reply quotations that reaffirm this entry. */
  readonly confirmations?: readonly EvidenceQuote[];
}
export interface BriefSection {
  readonly decisionId: DecisionId;
  readonly title: string;
  readonly status: DecisionStatus;
  readonly confirmed: readonly BriefEntry[];
  readonly unclear: readonly BriefEntry[];
}
export interface ProjectBrief {
  readonly id: string;
  readonly requestRef: string;
  readonly generatedAt: string;
  readonly sections: readonly BriefSection[];
  readonly exclusions: readonly BriefEntry[];
  readonly missing: readonly DecisionId[];
  /** User-authored notes; empty until editing is built. */
  readonly addedByUs: readonly BriefNote[];
  readonly appliedChanges?: readonly string[];
  readonly evidenceRefs: readonly string[];
  readonly warnings: readonly string[];
}

/** Freelancer-written content. Never evidence, never changes a status. */
export interface BriefNote {
  readonly id: string;
  /** "edit" is our wording beside a confirmed quotation; "note" is internal. */
  readonly kind: "edit" | "note";
  readonly decisionId?: DecisionId;
  readonly text: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** The request the text was written against. */
  readonly requestRef: string;
  readonly requirementId?: string;
  /** The client's wording an edit sits beside. */
  readonly originalValue?: string;
}

export interface ClientQuestion {
  /** Stable for the same analysis, so later replies can refer to it. */
  readonly id: string;
  readonly number: number;
  readonly decisionId: DecisionId;
  /** Every decision this question clarifies, including `decisionId`. */
  readonly covers: readonly DecisionId[];
  readonly text: string;
  readonly reason: string;
  readonly requirementIds: readonly string[];
  readonly evidence: readonly EvidenceQuote[];
  /** 1 scope, 2 deadline, 3 content, 4 definition of done, 5 design, 6 other. */
  readonly priority: 1 | 2 | 3 | 4 | 5 | 6;
  readonly answerStatus: "open" | "answered";
  readonly order: number;
  /** Suggested answers. Never evidence and never agreed requirements. */
  readonly answerMode?: AnswerMode;
  readonly answerOptions?: readonly AnswerOption[];
  readonly allowOther?: boolean;
  readonly allowsMultipleSelection?: boolean;
}

export type AnswerMode = "single" | "text" | "choice_other";
export interface AnswerOption { readonly optionLabel: "A" | "B" | "C"; readonly optionValue: string }

/** The freelancer's wording, kept beside the generated question. */
export interface QuestionEdit {
  readonly questionId: string;
  readonly requestRef: string;
  readonly originalText: string;
  readonly text: string;
  readonly options: readonly string[];
  readonly updatedAt: string;
}

/** Changes to which questions are in the draft and their order. */
export interface QuestionDraft {
  readonly requestRef: string;
  readonly order: readonly string[];
  readonly removed: readonly string[];
  readonly added: readonly { readonly id: string; readonly decisionId: DecisionId; readonly text: string; readonly options: readonly string[] }[];
}
export interface FrozenQuestionList {
  readonly id: string;
  readonly listId: string;
  readonly version: number;
  readonly createdAt: string;
  readonly requestRef: string;
  /** Fingerprint of the generated questions the draft started from. */
  readonly sourceId: string;
  readonly questions: readonly ClientQuestion[];
}

/** The client's words exactly as pasted. Parsed results will be stored separately. */
export interface ClientReply {
  readonly id: string;
  readonly text: string;
  /** Null when no question list had been finalized. */
  readonly snapshotId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly status: "draft" | "ready" | "reviewed";
  readonly error?: string;
}

export type ParsedAnswerStatus = "valid" | "invalid" | "ambiguous" | "duplicate" | "unrecognized";
/** `reply.text.slice(start, end) === text`. */
export interface SourceSpan { readonly start: number; readonly end: number; readonly text: string }

/** One numbered answer as read from the reply. `start`/`end` cover the whole answer, `rawText`. */
export interface ParsedClientAnswer {
  readonly id: string;
  /** Null when the frozen list has no question with this number. */
  readonly questionId: string | null;
  readonly questionNumber: number;
  readonly decisionId: DecisionId | null;
  /** "written" answers a free-text question; "other" is a response outside the listed choices. */
  readonly kind: "option" | "other" | "written";
  /** The number and letter exactly as the client typed them. */
  readonly answerCode: string;
  readonly optionLabel: AnswerOption["optionLabel"] | null;
  /** Copied from the frozen snapshot. */
  readonly optionText: string | null;
  readonly rawText: string;
  readonly start: number;
  readonly end: number;
  /** The client's own words for an Other or written answer. */
  readonly response: SourceSpan | null;
  readonly status: ParsedAnswerStatus;
  readonly problem?: string;
  readonly snapshotId: string;
}

export interface ParsedReplyResult {
  readonly replyId: string;
  /** The version of the reply that was read. */
  readonly replyUpdatedAt: string;
  readonly snapshotId: string | null;
  readonly validAnswers: readonly ParsedClientAnswer[];
  readonly invalidAnswers: readonly ParsedClientAnswer[];
  readonly ambiguousAnswers: readonly ParsedClientAnswer[];
  readonly duplicateAnswers: readonly ParsedClientAnswer[];
  readonly unrecognizedCodes: readonly ParsedClientAnswer[];
  /** Everything that is not part of a numbered answer. Not interpreted. */
  readonly freeText: readonly SourceSpan[];
  readonly warnings: readonly string[];
  readonly status: "parsed" | "needs_review" | "no_answers" | "error";
}

/** A quotation from a saved reply: `reply.text.slice(start, end) === text`. Never request evidence. */
export interface ReplyEvidence extends SourceSpan {
  readonly id: string;
  readonly replyId: string;
  readonly source: "reply";
}
/** Something the client's reply says. A proposal, not an agreed requirement. */
export interface ReplyRequirement {
  readonly id: string;
  readonly replyId: string;
  readonly decisionId: DecisionId;
  readonly type: RequirementType;
  readonly evidence: NonEmptyArray<ReplyEvidence>;
  /** Requirements from the original analysis about the same thing. Empty when none was found. */
  readonly relatedRequirementIds: readonly string[];
  /** Why it was placed where it is. */
  readonly note: string;
}
/** Statements that cannot both hold. Every side is kept, each from its own source. */
export interface ReplyConflict {
  readonly id: string;
  readonly decisionId: DecisionId;
  readonly explanation: string;
  readonly originalEvidence: readonly EvidenceQuote[];
  readonly replyRequirements: NonEmptyArray<ReplyRequirement>;
}
export interface UnclassifiedText extends SourceSpan { readonly reason: string }
export interface ReplyAnalysisResult {
  readonly replyId: string;
  readonly replyUpdatedAt: string;
  readonly snapshotId: string | null;
  /** The original analysis the reply was compared with. */
  readonly requestRef: string | null;
  readonly numberedAnswers: ParsedReplyResult;
  readonly newRequirements: readonly ReplyRequirement[];
  readonly changes: readonly ReplyRequirement[];
  readonly reaffirmed: readonly ReplyRequirement[];
  readonly newExclusions: readonly ReplyRequirement[];
  readonly conflicts: readonly ReplyConflict[];
  readonly uncertain: readonly ReplyRequirement[];
  readonly unclassified: readonly UnclassifiedText[];
  readonly evidence: readonly ReplyEvidence[];
  readonly warnings: readonly string[];
  readonly analyzedAt: string;
}

export type ChangeType =
  | "new_requirement" | "updated_requirement" | "new_exclusion" | "removed_requirement" | "changed_responsibility"
  | "changed_deadline" | "changed_budget" | "client_answer" | "reaffirmed" | "conflict_clarification";
export type ReviewStatus = "pending" | "accepted" | "rejected" | "needs_clarification";

/** A numbered answer behind a proposal, as it stands in the frozen list. Not a quotation from the request. */
export interface AnswerReference {
  readonly snapshotId: string;
  readonly questionId: string;
  readonly questionNumber: number;
  readonly questionText: string;
  readonly optionLabel: AnswerOption["optionLabel"] | null;
  readonly optionText: string | null;
  /** The client's own words, for an Other or written answer. */
  readonly response: string | null;
}

export interface ProposedChange {
  readonly id: string;
  readonly replyId: string;
  readonly decisionId: DecisionId;
  /** Original requirements this is about. Empty when there are none. */
  readonly requirementIds: readonly string[];
  readonly changeType: ChangeType;
  readonly previousValue: string;
  readonly proposedValue: string;
  readonly previousStatus: DecisionStatus;
  readonly proposedStatus: DecisionStatus;
  readonly originalEvidence: readonly EvidenceQuote[];
  readonly replyEvidence: readonly ReplyEvidence[];
  readonly answers: readonly AnswerReference[];
  readonly explanation: string;
  /** Why a person must choose. Null when nothing is opposed. */
  readonly conflict: string | null;
  readonly reviewStatus: ReviewStatus;
  readonly createdAt: string;
}

/** Something in the reply that deliberately produced no proposal. */
export interface ProposalWarning { readonly id: string; readonly reason: string; readonly text: string }

export interface ProposalSet {
  readonly replyId: string;
  readonly replyUpdatedAt: string;
  readonly requestRef: string;
  readonly proposals: readonly ProposedChange[];
  readonly warnings: readonly ProposalWarning[];
}

export interface ProposalReview {
  readonly status: Exclude<ReviewStatus, "pending">;
  readonly reviewedAt: string;
  readonly note: string | null;
  /** The suggestion exactly as it was reviewed. */
  readonly change: ProposedChange;
  readonly fingerprint: string;
}

export type HistoryAction = Exclude<ReviewStatus, "pending"> | "changed" | "outdated" | "applied";

export interface ChangeHistoryEntry {
  readonly id: string;
  readonly proposalId: string;
  /** Reply and proposal ID together, unique across replies. */
  readonly proposalKey: string;
  readonly requestRef: string;
  readonly decisionId: DecisionId;
  readonly changeType: ChangeType;
  readonly previousValue: string;
  readonly proposedValue: string;
  readonly conflict: string | null;
  readonly action: HistoryAction;
  readonly previousStatus: ReviewStatus;
  readonly newStatus: ReviewStatus;
  readonly at: string;
  readonly note: string | null;
  readonly originalEvidence: readonly EvidenceQuote[];
  readonly replyEvidence: readonly ReplyEvidence[];
  readonly questions: readonly AnswerReference[];
  /** What supporting information was missing. */
  readonly limitations: readonly string[];
  /** Stops an automatic event being recorded twice. */
  readonly eventRef?: string;
}

export interface AppliedChange { readonly id: string; readonly requestRef: string; readonly appliedAt: string; readonly change: ProposedChange }

export interface ArchivedChecklistItem extends ChecklistItem {
  readonly reason: "removed" | "replaced";
  readonly archivedBy: string;
  readonly archivedProposalId: string;
  readonly archivedAt: string;
  readonly archiveEvidence: readonly ReplyEvidence[];
}
