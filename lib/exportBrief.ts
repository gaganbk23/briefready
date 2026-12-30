import { editFor, needsReview, originalOf } from "./briefEdits";
import { generateDeliverablesChecklist, ruledOut } from "./checklist";
import { DECISION_CATEGORIES } from "./constants";
import { MISSING_TEXT } from "./projectBrief";
import type { ChecklistItem, BriefEntry, BriefNote, ChecklistCompletion, DecisionId, ProjectBrief, RequirementItem } from "../types/briefready";

/** The saved data that lives beside the brief. */
export interface ExportData {
  notes?: readonly BriefNote[];
  requirements?: readonly RequirementItem[];
  done?: readonly ChecklistCompletion[];
  /** The synchronized checklist, when client changes have been applied. */
  items?: readonly ChecklistItem[];
}

const HEADINGS = ["Goal", "Audience", "Deliverables", "Pages and Features", "Content", "Design", "Devices", "Deadline", "Budget", "Responsibilities", "Definition of Done", "Maintenance"];
const heading = (id?: DecisionId) => HEADINGS[DECISION_CATEGORIES.findIndex(c => c.id === id)] ?? "General";
const lines = (text: string) => text.split(/\r\n|\r|\n/);

function build(brief: ProjectBrief, { notes = [], requirements = [], done = [], items: synced }: ExportData, md: boolean): string {
  if (!brief || brief.sections?.length !== DECISION_CATEGORIES.length || !brief.requestRef || Number.isNaN(Date.parse(brief.generatedAt))) {
    throw new Error("The project brief is incomplete. Generate it again before copying.");
  }
  if (!notes.length && !brief.exclusions.length && !brief.sections.some(s => s.confirmed.length || s.unclear.length)) {
    throw new Error("There is nothing to copy yet: the brief has no client statements or notes.");
  }
  // Escaping keeps the client's characters visible instead of being read as formatting.
  const esc = (line: string) => md ? line.replace(/[\\`*_[\]<>|~&]/g, "\\$&").replace(/^(\s*)([#+=-])/, "$1\\$2").replace(/^(\s*\d+)([.)])/, "$1\\$2") : line;
  const out: string[] = [];
  const title = (text: string) => out.push("", md ? `## ${text}` : `${text.toUpperCase()}\n${"-".repeat(text.length)}`, "");
  const status = (text: string) => out.push(md ? `**${text}**` : `${text}:`, "");
  const block = (text: string, first: string, rest: string) => lines(text).forEach((l, i) => out.push((i ? rest : first) + esc(l)));
  const quotes = (entry: BriefEntry) => {
    for (const q of [...entry.evidence, ...(entry.confirmations ?? [])]) {
      const answer = q.source === "reply" ? entry.picked?.[entry.evidence.indexOf(q)] : undefined;
      if (md) block(q.text, "> ", "> ");
      else block(`“${q.text}”`, "- ", "  ");
      out.push(md ? ">" : "", `${md ? "> " : "  "}Ref: ${answer ? `Client ${answer.optionLabel ? `picked ${answer.questionNumber}${answer.optionLabel}` : `answered question ${answer.questionNumber}`} to: ${esc(answer.questionText)}` : `${q.source === "reply" ? "Client reply" : entry.requestRef}, characters ${q.start}–${q.end}`}`, "");
    }
  };
  const ours = (label: string, note: BriefNote) => {
    block(note.text, `- ${md ? `**${label}:**` : `${label}:`} `, "  ");
    if (needsReview(note, brief)) out.push("  (Needs review: the source has changed)");
    out.push("");
  };

  const contradicted = ruledOut(brief);
  const open: { id: DecisionId; entry: BriefEntry; reason?: string }[] = [];
  const inline = new Set<string>();

  out.push(md ? "# Project Brief — BriefReady" : "BRIEFREADY\nPROJECT BRIEF");
  title("Project Overview");
  out.push("- Status: Draft", `- Generated: ${new Date(brief.generatedAt).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" })}`, `- Request reference: ${brief.requestRef}`);

  brief.sections.forEach(section => {
    const id = section.decisionId;
    const agreed = section.confirmed.filter(e => !contradicted(e));
    const pending = [...section.unclear.map(entry => ({ id, entry, reason: entry.reason })),
      ...section.confirmed.filter(contradicted).map(entry => ({ id, entry, reason: "The same wording is also ruled out under Not Wanted / Excluded." }))];
    open.push(...pending);
    title(heading(id));
    if (agreed.length) {
      status("Confirmed");
      for (const entry of agreed) {
        quotes(entry);
        const edit = editFor(notes, entry);
        if (edit) { inline.add(edit.id); ours("Added by us (our wording)", edit); }
      }
    }
    if (pending.length || section.status === "unclear") status("To be confirmed (see the To Be Confirmed section)");
    else if (section.status === "missing") { status("Missing"); out.push(MISSING_TEXT); }
    else if (!agreed.length) out.push("See Not Wanted / Excluded.");
  });

  title("To Be Confirmed");
  if (!open.length) out.push("No client statements are awaiting confirmation.");
  for (const { id, entry, reason } of open) {
    status(`${heading(id)}: not agreed`);
    quotes(entry);
    if (reason) out.push(`Why it is open: ${esc(reason)}`, "");
  }

  title("Not Wanted / Excluded");
  if (!brief.exclusions.length) out.push("No confirmed exclusions.");
  brief.exclusions.forEach(quotes);

  title("Added by Us");
  const others = notes.filter(n => !inline.has(n.id));
  if (!others.length) out.push(inline.size ? "No other additions. Our wording is shown in the sections above." : "Nothing added.");
  for (const note of others) ours(`Added by us (${heading(note.decisionId)})`, note);

  title("Deliverables Checklist");
  const items = synced ?? generateDeliverablesChecklist(brief, requirements, done);
  if (!items.length) out.push("No confirmed deliverables are available yet.");
  for (const item of items) {
    const box = md ? `- [${item.completed ? "x" : " "}] ` : `${item.completed ? "[COMPLETED]" : "[PENDING]"} `;
    out.push(box + lines(item.requirement).map(esc).join(" ") + (item.needsReview ? " (needs review: the requirement changed)" : ""));
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export const exportBriefAsText = (brief: ProjectBrief, data: ExportData = {}) => build(brief, data, false);
export const exportBriefAsMarkdown = (brief: ProjectBrief, data: ExportData = {}) => build(brief, data, true);

/** False when the browser has no clipboard or refuses access. */
export async function copyToClipboard(text: string, clipboard: Pick<Clipboard, "writeText"> | undefined = globalThis.navigator?.clipboard): Promise<boolean> {
  if (!text.trim() || !clipboard) return false;
  try { await clipboard.writeText(text); return true; } catch { return false; }
}
