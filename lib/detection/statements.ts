import type { Clause } from "./shared";
import { trimEnd } from "./shared";

/** Sentence-level spans shared by the Definition of done and Maintenance detectors. */
export function statements(clause: Clause): { text: string; start: number; end: number }[] {
  const parts: { text: string; start: number; end: number }[] = [];
  let from = 0;
  const add = (to: number) => {
    const lead = /^(?:\s|[-*•]|\d+[.)](?=\s)|(?:and|also|so)\b)*/i.exec(clause.text.slice(from, to))![0].length;
    const start = from + lead, end = trimEnd(clause.text, start, to);
    if (end > start) parts.push({ text: clause.text.slice(start, end), start: clause.start + start, end: clause.start + end });
  };
  for (const m of clause.text.matchAll(/,?\s+and\s+(?=(?:we|i|you|the)\b)/gi)) { add(m.index); from = m.index + m[0].length; }
  add(clause.text.length);
  return parts;
}

export const normalise = (text: string): string => text.toLowerCase().replace(/\s+/g, " ");
