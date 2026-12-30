/**
 * A matching-friendly copy of the request. Only line endings, curly quotes and
 * unusual spaces are unified; wording, case and punctuation marks are untouched.
 * Quote evidence from `original`, never from `text`.
 */
export interface PreparedAnalysisInput {
  readonly original: string;
  readonly text: string;
  /** `offsets[i]` is where `text[i]` starts in `original`. The last entry is `original.length`. */
  readonly offsets: readonly number[];
}

const normalizeChar = (char: string): string =>
  /[‘’‚‛ʼ]/.test(char) ? "'" : /[“”„‟]/.test(char) ? '"' : /\p{Zs}/u.test(char) ? " " : char;

export function prepareAnalysisInput(original: string): PreparedAnalysisInput {
  let text = "";
  const offsets: number[] = [];
  for (let i = 0; i < original.length; i++) {
    offsets.push(i);
    const char = original.charAt(i);
    if (char === "\r") {
      text += "\n";
      if (original.charAt(i + 1) === "\n") i++; // CRLF becomes one LF
    } else {
      text += normalizeChar(char);
    }
  }
  offsets.push(original.length);
  return { original, text, offsets };
}

/** Converts a `[start, end)` range in `text` to the matching range and quote in `original`. */
export function toOriginalSpan({ original, offsets }: PreparedAnalysisInput, start: number, end: number) {
  const from = offsets[start];
  const to = offsets[end];
  if (from === undefined || to === undefined || start >= end) throw new RangeError(`Invalid range: ${start}-${end}`);
  return { start: from, end: to, text: original.slice(from, to) };
}
