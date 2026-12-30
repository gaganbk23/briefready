import type { BriefEntry, BriefNote, BriefSection, DecisionId, ProjectBrief } from "../types/briefready";

export const originalOf = (entry: BriefEntry) => entry.evidence.map(q => q.text).join("\n");

/** The edit attached to this entry, only while both its ID and the client's wording are unchanged. */
export const editFor = (notes: readonly BriefNote[], entry: BriefEntry) =>
  notes.find(n => n.kind === "edit" && n.requirementId === entry.requirementId && n.originalValue === originalOf(entry));

export const needsReview = (note: BriefNote, brief: ProjectBrief) =>
  note.requestRef !== brief.requestRef || (note.kind === "edit"
    && !brief.sections.some(s => s.confirmed.some(e => editFor([note], e))));

const newId = () => `NOTE-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
type Input = Pick<BriefNote, "kind" | "text" | "requestRef" | "decisionId" | "requirementId" | "originalValue">;

/** Adds a note, or updates the one with `id`. Blank text changes nothing. */
export function putNote(notes: readonly BriefNote[], input: Input, id?: string, now = new Date().toISOString()): readonly BriefNote[] {
  if (!input.text.trim()) return notes;
  const old = notes.find(n => n.id === id);
  if (!old) return [...notes, { ...input, id: newId(), createdAt: now, updatedAt: now }];
  if (old.text === input.text) return notes;
  return notes.map(n => n === old ? { ...old, text: input.text, requestRef: input.requestRef, updatedAt: now } : n);
}
export const removeNote = (notes: readonly BriefNote[], id: string) => notes.filter(n => n.id !== id);

export interface Field { key: string; label: string; value: string; initial: string; input: Omit<Input, "text">; id?: string }

/** One field per confirmed entry, plus an internal note where something is still open. */
export function sectionFields(section: BriefSection, notes: readonly BriefNote[], requestRef: string): Field[] {
  const { decisionId } = section;
  const fields: Field[] = section.confirmed.map(entry => {
    const edit = editFor(notes, entry), originalValue = originalOf(entry), value = edit?.text ?? originalValue;
    return { key: entry.requirementId, label: "Your wording (the client’s quotation is kept)", value, initial: value, id: edit?.id,
      input: { kind: "edit", decisionId, requirementId: entry.requirementId, originalValue, requestRef } };
  });
  if (section.status !== "confirmed" || !fields.length) {
    fields.push({ key: "note", label: "New internal note", value: "", initial: "", input: { kind: "note", decisionId, requestRef } });
  }
  return fields;
}

/** Validates, then saves only this section's changed fields. */
export function saveSection(notes: readonly BriefNote[], fields: readonly Field[], now?: string): { notes: readonly BriefNote[]; error?: string } {
  if (fields.some(f => f.initial && !f.value.trim())) return { notes, error: "Text cannot be empty. Cancel to keep it as it was." };
  const changed = fields.filter(f => f.value !== f.initial);
  if (!changed.length) return { notes, error: "Nothing to save yet. Enter a change or select Cancel." };
  return { notes: changed.reduce((all, f) => {
    // Restoring the client's exact words removes our edit.
    if (f.input.kind === "edit" && f.value === f.input.originalValue) return f.id ? removeNote(all, f.id) : all;
    return putNote(all, { ...f.input, text: f.value }, f.id, now);
  }, notes) };
}

export const categoryNotes = (notes: readonly BriefNote[], decisionId: DecisionId) =>
  notes.filter(n => n.kind === "note" && n.decisionId === decisionId);
