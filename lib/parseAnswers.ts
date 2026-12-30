import type { AnswerOption, ClientQuestion, ClientReply, FrozenQuestionList, ParsedClientAnswer, ParsedReplyResult, SourceSpan } from "../types/briefready";

/*
 * Reads explicitly numbered answers from a reply, against one frozen question list.
 * A number counts only where an answer can start (start of a line, after punctuation, or after
 * another answer) and only when what follows it reads as an answer. Anything else stays free text.
 */

/** A possible start: "3", "Q3", "Question 3". Not part of a word, price or decimal. */
const CANDIDATE = /(?<![\p{L}\p{N}$₹€£])(?<!\d[.,:/])(?:(?:question|q)[ \t]*\.?[ \t]*#?[ \t]*)?\d{1,3}(?!\d)/giu;
const HEAD = /(?:(question|q)[ \t]*\.?[ \t]*#?[ \t]*)?(\d{1,3})/iuy;
const SEPARATOR = /[ \t]*(?:[:.)=\-–—：）][ \t]*)*/y;
const OTHER = /other(?![\p{L}\p{N}])/iuy;
const DELIMITER = /[ \t]*[:\-–—：][ \t]*/y;
const LETTER = /(?:option[ \t]+)?\(?([a-z])(?![\p{L}\p{N}'’])\)?/iuy;
const JOINED = /(?:option[ \t]+)?([a-c]{2,3})(?![\p{L}\p{N}'’])/iuy;
const MORE = /[ \t]*(?:,|&|\+|\/|and(?![\p{L}]))[ \t]*(?:option[ \t]+)?\(?([a-c])(?![\p{L}\p{N}'’])\)?/iuy;
/** What may follow an option letter. A following word means it was not an answer code. */
const CLOSED = /[ \t]*(?:$|[\r\n,;|/&+)\](:!，、；。：]|\.(?!\p{L}\.)|(?<=[ \t])[-–—]|[-–—](?=\s)|and(?![\p{L}])|(?:q(?:uestion)?[ \t]*)?\d{1,3}[ \t]*[).:]?[ \t]*[a-c](?![\p{L}\p{N}]))/iuy;
const NEXT_ANSWER = /[,;.][ \t]*(?=(?:q(?:uestion)?[ \t]*)?\d{1,3}[ \t]*[).:\-]?[ \t]*(?:[a-c](?![\p{L}\p{N}'’])(?![ \t]+\p{L})|other[ \t]*:))/iu;
const LINE_START = /^[ \t]*(?:[-*•][ \t]+)?$/;
const CHAIN = /^(?:[\s,;.|/&+)\]，、；。\-–—]|and(?![\p{L}]))*$/iu;
const AFTER_PUNCTUATION = /[.!?:;,，；。：][ \t]+$/;
const LABELS = ["A", "B", "C", "D"];

const at = (pattern: RegExp, text: string, index: number) => { pattern.lastIndex = index; return pattern.exec(text); };
const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

interface Token {
  number: number; start: number; end: number; code: string; kind: ParsedClientAnswer["kind"];
  label?: string; response?: SourceSpan; unreadable?: string;
}

function span(text: string, start: number, end: number): SourceSpan {
  return { start, end, text: text.slice(start, end) };
}

/** The client's words from `from` to the end of the line, or up to the next answer on it. */
function written(text: string, from: number): SourceSpan {
  const newline = text.slice(from).search(/[\r\n]/);
  let line = text.slice(from, newline < 0 ? text.length : from + newline);
  const next = NEXT_ANSWER.exec(line);
  if (next) line = line.slice(0, next.index + (next[0].startsWith(".") ? 1 : 0));
  return span(text, from, from + line.replace(/[\s,;]+$/u, "").length);
}

/** One candidate may hold several letters ("1A and C"), so this returns a list. Empty means free text. */
function read(text: string, start: number, lineStart: boolean, chained: boolean, questions: readonly ClientQuestion[], warnings: string[]): Token[] {
  const head = at(HEAD, text, start)!;
  const prefixed = !!head[1], number = Number(head[2]);
  const separator = at(SEPARATOR, text, start + head[0].length)![0];
  const from = start + head[0].length + separator.length;
  const question = questions.find(q => q.number === number);
  const punctuated = /[:.)=\-–—：）]/.test(separator);
  const unreadable = (end: number, why: string): Token[] => [{ number, start, end, code: text.slice(start, end), kind: "option", unreadable: why }];

  if (at(OTHER, text, from)) {
    const afterWord = from + 5;
    const delimiter = at(DELIMITER, text, afterWord);
    const response = delimiter && written(text, afterWord + delimiter[0].length);
    if (response?.text) return [{ number, start, end: response.end, code: text.slice(start, afterWord), kind: "other", response }];
    if (/^[ \t:\-–—：.]*(?=[\r\n]|$)/.test(text.slice(afterWord))) return unreadable(afterWord, "“Other” has no explanation after it.");
    return [];
  }

  const joined = at(JOINED, text, from);
  const single = joined ? null : at(LETTER, text, from);
  if (joined || single) {
    const found = joined ? [...joined[1]!].map(label => ({ label, end: from + joined[0].length }))
      : [{ label: single![1]!, end: from + single![0].length }];
    for (let more; (more = at(MORE, text, found.at(-1)!.end));) found.push({ label: more[1]!, end: found.at(-1)!.end + more[0].length });
    // Give back trailing letters that turn out to start a sentence ("1B, a blog would help").
    while (found.length > 1 && !at(CLOSED, text, found.at(-1)!.end)) found.pop();
    const end = found.at(-1)!.end;

    // "2D - our own wording": the letter after the last choice, with an explanation, is an Other answer.
    const next = LABELS[question?.answerOptions?.length ?? 0];
    if (found.length === 1 && question?.allowOther && question.answerOptions?.length && found[0]!.label.toUpperCase() === next) {
      const delimiter = at(DELIMITER, text, end);
      const response = delimiter && written(text, end + delimiter[0].length);
      if (response?.text) {
        warnings.push(`Question ${number}: “${next}” is not a listed choice. The words after it were read as an Other answer.`);
        return [{ number, start, end: response.end, code: text.slice(start, end), kind: "other", response }];
      }
    }
    if (at(CLOSED, text, end)) {
      return found.map(f => ({ number, start, end, code: text.slice(start, end), kind: "option" as const, label: f.label.toUpperCase() }));
    }
  }

  // Not a letter code: a written answer needs "3:", "3)", "3." or "3 -", at the start of a line or after ":".
  const marked = punctuated && /[ \t]$/.test(separator);
  if (!(lineStart || (chained && separator.includes(":")) || (prefixed && punctuated)) || !(marked || (prefixed && punctuated))) {
    if (lineStart && punctuated && /^[ \t]*(?=[\r\n]|$)/.test(text.slice(from))) return unreadable(start + head[0].length + separator.trimEnd().length, "There is no answer after the number.");
    return [];
  }
  const response = written(text, from);
  if (!/[\p{L}\p{N}\p{S}]/u.test(response.text) || /^option$/i.test(response.text)) {
    return unreadable(Math.max(response.end, start + head[0].length + separator.trimEnd().length), "There is no answer after the number.");
  }
  if (/[-–—]/.test(separator) && /^\d/.test(response.text)) return []; // "3 - 4 weeks" is a range.
  if (/^(?:[Oo]ption[ \t]+[A-Za-z]|[BC]|[a-c](?=[ \t]*\?))(?![\p{L}\p{N}])/u.test(response.text)) {
    return unreadable(response.end, "It starts with a letter but carries other words, so the choice is not certain.");
  }
  if (question && words(response.text) === words(question.text)) {
    warnings.push(`Question ${number} appears to be quoted back, so that line was not counted as an answer.`);
    return [];
  }
  const kind = question && question.answerMode !== "text" ? "other" : "written";
  return [{ number, start, end: response.end, code: text.slice(start, start + head[0].length), kind, response }];
}

function scan(text: string, questions: readonly ClientQuestion[], warnings: string[]): Token[] {
  const tokens: Token[] = [];
  let consumed = 0;
  for (const match of text.matchAll(CANDIDATE)) {
    const start = match.index;
    if (start < consumed) continue;
    const lineFrom = Math.max(text.lastIndexOf("\n", start - 1), text.lastIndexOf("\r", start - 1)) + 1;
    const before = text.slice(lineFrom, start);
    if (/^[ \t]*>/.test(before) || /^[ \t]*>/.test(text.slice(lineFrom))) continue; // Quoted email text.
    const lineStart = LINE_START.test(before);
    const chained = tokens.length > 0 && CHAIN.test(text.slice(consumed, start));
    if (!lineStart && !chained && !AFTER_PUNCTUATION.test(before)) continue;
    const found = read(text, start, lineStart, chained, questions, warnings);
    if (found.length) { tokens.push(...found); consumed = found[0]!.end; }
  }
  return tokens;
}

function toAnswer(token: Token, id: string, text: string, list: FrozenQuestionList): ParsedClientAnswer {
  const question = list.questions.find(q => q.number === token.number);
  const option = question?.answerOptions?.find(o => o.optionLabel === token.label);
  let status: ParsedClientAnswer["status"] = "valid", problem: string | undefined;
  const invalid = (why: string) => { status = "invalid"; problem = why; };
  if (token.unreadable) { status = "unrecognized"; problem = token.unreadable; }
  else if (!question) invalid(`There is no question ${token.number}. This list has ${list.questions.length}.`);
  else if (token.kind === "option" && !question.answerOptions?.length) invalid(`Question ${token.number} asks for a written answer and has no letter choices.`);
  else if (token.kind === "option" && !option) invalid(`Question ${token.number} has no choice ${token.label}.`);
  else if (token.kind === "other" && !question.allowOther) invalid(`Question ${token.number} does not accept an Other answer.`);
  return { id, snapshotId: list.id, questionId: question?.id ?? null, questionNumber: token.number, decisionId: question?.decisionId ?? null,
    kind: token.kind, answerCode: token.code, optionLabel: (option?.optionLabel ?? null) as AnswerOption["optionLabel"] | null,
    optionText: option?.optionValue ?? null, rawText: text.slice(token.start, token.end), start: token.start, end: token.end,
    response: token.response ?? null, status, ...(problem ? { problem } : {}) };
}

/** Marks repeats and contradictions. Never picks one of two different answers. */
function settle(answers: readonly ParsedClientAnswer[], list: FrozenQuestionList): ParsedClientAnswer[] {
  // An unlisted letter has no optionLabel; the problem text names it, so different letters stay different.
  const value = (a: ParsedClientAnswer) => a.kind === "option" ? a.optionLabel ?? a.problem : `text:${words(a.response!.text) || a.response!.text}`;
  const result = [...answers];
  for (const question of list.questions) {
    const mine = result.map((a, i) => ({ a, i })).filter(x => x.a.questionId === question.id && x.a.status !== "unrecognized");
    const multiple = !!question.allowsMultipleSelection;
    const differs = (items: typeof mine) => new Set(items.map(x => value(x.a))).size > 1;
    const clash = multiple ? (differs(mine.filter(x => x.a.kind !== "option")) ? mine.filter(x => x.a.kind !== "option") : []) : differs(mine) ? mine : [];
    const seen = new Set<unknown>();
    for (const { a, i } of mine) {
      if (a.status !== "valid") continue;
      if (clash.some(x => x.i === i)) result[i] = { ...a, status: "ambiguous", problem: `Question ${question.number} has different answers${multiple ? "" : " but allows only one"}. Ask your client which they mean.` };
      else if (seen.has(value(a))) result[i] = { ...a, status: "duplicate", problem: "The same answer was already given. It is counted once." };
      seen.add(value(a));
    }
  }
  return result;
}

function leftovers(text: string, tokens: readonly Token[]): SourceSpan[] {
  const gaps: SourceSpan[] = [];
  let from = 0;
  for (const token of [...tokens, { start: text.length, end: text.length }]) {
    if (token.start >= from) {
      const gap = text.slice(from, token.start);
      const lead = /^(?:[\s,;.|/&+)\]，、；。]|and(?=\s*$))*/iu.exec(gap)![0].length;
      const body = gap.slice(lead).replace(/(?:[\s,;|]|(?<![\p{L}])and)+$/iu, "");
      if (/[\p{L}\p{N}\p{S}]/u.test(body)) gaps.push(span(text, from + lead, from + lead + body.length));
    }
    from = Math.max(from, token.end);
  }
  return gaps;
}

export function parseNumberedAnswers(reply: ClientReply, frozenQuestionList: FrozenQuestionList | null | undefined): ParsedReplyResult {
  const base = { replyId: reply.id, replyUpdatedAt: reply.updatedAt, snapshotId: reply.snapshotId, validAnswers: [], invalidAnswers: [],
    ambiguousAnswers: [], duplicateAnswers: [], unrecognizedCodes: [] };
  const list = frozenQuestionList;
  const error = !reply.snapshotId ? "This reply is not linked to a finalized question list, so numbered answers cannot be matched."
    : !list || !Array.isArray(list.questions) || !list.questions.length ? "The question list for this reply could not be found."
    : list.id !== reply.snapshotId ? "That is not the question list this reply was saved against." : "";
  if (error || !list) return { ...base, freeText: leftovers(reply.text, []), warnings: [error], status: "error" };

  const warnings: string[] = [];
  const tokens = scan(reply.text, list.questions, warnings);
  const answers = settle(tokens.map((t, i) => toAnswer(t, `${reply.id}-A${i + 1}`, reply.text, list)), list);
  const freeText = leftovers(reply.text, tokens);
  for (const part of freeText) {
    for (const code of part.text.match(/(?<![\p{L}\p{N}$₹€£.])\d{1,3}[a-c](?![\p{L}\p{N}'’])/giu) ?? []) {
      warnings.push(`“${code}” appears inside other text and was not counted as an answer.`);
    }
  }
  for (const token of tokens) {
    const nextAnswer = tokens.find(t => t.start >= token.end);
    const onlySeparators = !!nextAnswer && CHAIN.test(reply.text.slice(token.end, nextAnswer.start));
    if (token.kind === "option" && !token.unreadable && !onlySeparators && /^[ \t]*[-–—(:：]/.test(reply.text.slice(token.end))) {
      warnings.push(`Text follows “${token.code}” on the same line. Read it before relying on that answer.`);
    }
  }
  for (const token of tokens) {
    if (token.response && /(?<![\p{L}\p{N}])\d{1,3}[ \t]*[:)][ \t]*\S/u.test(token.response.text)) {
      warnings.push(`The answer to question ${token.number} may contain another numbered answer. Check its wording.`);
    }
  }
  const of = (status: ParsedClientAnswer["status"]) => answers.filter(a => a.status === status);
  const unique = [...new Set(warnings)];
  const trouble = unique.length || answers.some(a => a.status !== "valid");
  return { ...base, validAnswers: of("valid"), invalidAnswers: of("invalid"), ambiguousAnswers: of("ambiguous"), duplicateAnswers: of("duplicate"),
    unrecognizedCodes: of("unrecognized"), freeText, warnings: unique, status: trouble ? "needs_review" : answers.length ? "parsed" : "no_answers" };
}
