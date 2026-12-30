import { LIMIT, MIN_LENGTH } from "./constants";

export type RequestError = "empty" | "whitespace_only" | "too_short" | "too_long";

export type RequestValidation =
  | { readonly valid: true; readonly length: number }
  | { readonly valid: false; readonly length: number; readonly error: RequestError; readonly message: string };

/**
 * The one counting convention for the counter and the limit: UTF-16 code units
 * (`String.length`), the same units as evidence positions. Most emoji count as 2 or more.
 */
export const countCharacters = (request: string): number => request.length;

/** Reports on the text. Never changes or truncates it. */
export function validateRequest(request: string): RequestValidation {
  const length = countCharacters(request);
  const fail = (error: RequestError, message: string): RequestValidation => ({ valid: false, length, error, message });
  const trimmed = request.trim();

  if (length === 0) return fail("empty", "Paste your client's request to continue.");
  if (trimmed === "") return fail("whitespace_only", "The request contains only spaces or line breaks.");
  if (length > LIMIT) {
    const extra = (length - LIMIT).toLocaleString("en-US");
    return fail("too_long", `Too long by ${extra}. Shorten the request to 5,000 characters to continue.`);
  }
  if (trimmed.length < MIN_LENGTH) return fail("too_short", `Enter at least ${MIN_LENGTH} characters to continue.`);
  return { valid: true, length };
}

export interface PreprocessedRequest {
  /** The client's text exactly as received: the source of truth for evidence. */
  readonly original: string;
  readonly validation: RequestValidation;
}

export function preprocessRequest(original: string): PreprocessedRequest {
  return { original, validation: validateRequest(original) };
}
