import { clashes as budgetClashes, valueOf as budgetValue } from "./detection/budget";
import { ASSETS, TERMS as CONTENT } from "./detection/content";
import { TERMS as DESIGN } from "./detection/design";
import { TERMS as DEVICES } from "./detection/devices";
import { TOPICS } from "./detection/maintenance";
import { findMentions, type Term } from "./detection/mentions";
import { TERMS as PAGES } from "./detection/pagesFeatures";
import { ACTIONS, OBJECTS } from "./detection/responsibilities";
import type { RequirementItem } from "../types/briefready";

/*
 * Whether two requirements of the same decision are about the same thing, and whether they agree.
 * The vocabulary is the detectors' own; nothing new is detected here.
 */

const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const quote = (item: RequirementItem) => item.evidence[0].text;
const mentioned = (text: string, terms: readonly Term[]) => findMentions(text, terms)
  .map(m => (m.key === "named page" ? text.slice(m.from, m.to).toLowerCase() : m.key).replace(/s? page$|s$/g, "").replace(/^image /, ""));
const named = (text: string, list: readonly (readonly [string, RegExp])[]) => list.filter(([, p]) => p.test(text)).map(([n]) => n);

const OUTPUTS: readonly [string, RegExp][] = [
  ["mobile app", /\b(?:mobile|ios|android) app/i], ["website", /\b(?:web ?site|site|redesign)\b/i], ["app", /\bapp(?:lication)?s?\b/i],
  ["store", /\b(?:store|shop)\b/i], ["logo", /\blogo/i], ["brochure", /\bbrochure/i], ["flyer", /\bflyer/i], ["poster", /\bposter/i],
  ["business card", /\bbusiness card/i], ["banner", /\bbanner/i], ["newsletter", /\bnewsletter/i], ["presentation", /\b(?:presentation|pitch deck)/i],
  ["video", /\bvideo/i], ["landing page", /\blanding page/i], ["portfolio", /\bportfolio/i],
];
/** Free phrases (goals, audiences, acceptance conditions) match only on the same wording. */
const FILLER = /\b(?:actually|also|now|still|do not|don t|not|no longer|no|please|we|i|our|the|a|an|to)\b/g;
const phrase = (item: RequirementItem) => words(quote(item)).replace(FILLER, " ").replace(/\s+/g, " ").trim();

function subjects(item: RequirementItem): string[] {
  const text = quote(item);
  switch (item.decisionId) {
    case "pages_features": return mentioned(text, PAGES);
    case "content": return mentioned(text, [...CONTENT, ...ASSETS]);
    case "devices": return mentioned(text, DEVICES);
    case "design": return findMentions(text, DESIGN).map(m => m.key.split(":")[0]!);
    case "deliverables": return named(text, OUTPUTS).slice(0, 1);
    case "maintenance": return named(text, TOPICS.map(([n, p]) => [n, p] as const)).slice(0, 1);
    case "responsibilities": {
      const objects = named(item.details?.task ?? text, OBJECTS);
      return objects.length ? objects : named(text, ACTIONS);
    }
    default: return [];
  }
}

export function sameSubject(a: RequirementItem, b: RequirementItem): boolean {
  if (a.decisionId !== b.decisionId) return false;
  // A project has one budget and one delivery date.
  if (a.decisionId === "budget" || a.decisionId === "deadline") return true;
  const x = subjects(a), y = subjects(b);
  if (x.length && y.length) return x.some(s => y.includes(s));
  const p = ` ${phrase(a)} `, q = ` ${phrase(b)} `;
  return p.trim() !== "" && q.trim() !== "" && (p.includes(q) || q.includes(p));
}

/** A date as comparable words: "by 10th Jan" and "10 January" are the same. Nothing is converted. */
const date = (item: RequirementItem) => words(quote(item))
  .replace(/\b(?:by|before|on|until|till|due|the|of|no|not|later|than|instead|rather)\b/g, " ")
  .replace(/(\d)(?:st|nd|rd|th)\b/g, "$1")
  .replace(/\b(jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)[a-z]*/g, "$1")
  .split(/\s+/).filter(Boolean).sort().join(" ");

/**
 * "same": agrees. "differs": a replacement to review. "contradicts": cannot both hold.
 * Call only for two items of the same type about the same subject.
 */
export function agreement(before: RequirementItem, after: RequirementItem): "same" | "differs" | "contradicts" {
  switch (after.decisionId) {
    case "deadline": {
      const a = date(before), b = date(after);
      const short = a.length < b.length ? a : b, long = short === a ? b : a;
      // A year given on one side only does not make the dates different.
      return a === b || long.replace(/\b20\d\d\b/, "").replace(/\s+/g, " ").trim() === short ? "same" : "contradicts";
    }
    case "budget": {
      const a = budgetValue(before), b = budgetValue(after);
      if (!a || !b) return words(quote(before)) === words(quote(after)) ? "same" : "differs";
      if (a.low === b.low && a.high === b.high && (!a.currency || !b.currency || a.currency === b.currency)) return "same";
      return budgetClashes(before, after) ? "contradicts" : "differs";
    }
    case "responsibilities": return before.details?.party === after.details?.party ? "same" : "differs";
    case "maintenance": {
      const changed = (x?: string, y?: string) => !!y && words(x ?? "") !== words(y);
      return changed(before.details?.duration, after.details?.duration) || changed(before.details?.frequency, after.details?.frequency) ? "differs" : "same";
    }
    case "design": {
      const value = (i: RequirementItem) => words(quote(i)).replace(/\b(?:use|prefer|in|theme|mode|colou?rs?|scheme|design|and|the|a)\b/g, " ").replace(/\s+/g, " ").trim();
      const single = subjects(after).some(s => s === "theme" || s === "colour");
      return single && value(before) !== value(after) ? "contradicts" : "same";
    }
    case "content": {
      // The detector's note says who supplies the material.
      const supplier = (i: RequirementItem) => /client will supply|you to supply|both sides/.exec(i.explanation ?? "")?.[0];
      const a = supplier(before), b = supplier(after);
      return a && b && a !== b ? "differs" : "same";
    }
    default: return "same";
  }
}
