import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRequest } from "../lib/analyzeRequest";
import { generateProjectBrief } from "../lib/projectBrief";
import { putNote, saveSection, sectionFields } from "../lib/briefEdits";
import { generateDeliverablesChecklist, setCompletion } from "../lib/checklist";
import { copyToClipboard, exportBriefAsMarkdown as md, exportBriefAsText as txt } from "../lib/exportBrief";

const REQUEST = "We need a new website with a menu page and a contact form, and maybe a blog. We do not need a gallery page. Our budget is ₹50,000.";
const analysis = analyzeRequest(REQUEST), brief = generateProjectBrief(analysis), requirements = analysis.requirements;
const section = brief.sections.find(s => s.decisionId === "pages_features")!;
const edits = saveSection([], sectionFields(section, [], brief.requestRef).map((f, i) => i ? f : { ...f, value: "Menu — café <list>" })).notes;
const notes = putNote(edits, { kind: "note", text: "Ask about 日本語\n## Goal", requestRef: brief.requestRef });
const done = setCompletion([], generateDeliverablesChecklist(brief, requirements)[0]!, true);
const data = { notes, requirements, done };
const text = txt(brief, data), mark = md(brief, data);
const part = (s: string, from: string, to: string) => s.slice(s.indexOf(from), s.indexOf(to));

test("both formats have branding, draft status, date, reference and 12 sections in order", () => {
  assert.match(text, /^BRIEFREADY\nPROJECT BRIEF/);
  assert.match(mark, /^# Project Brief — BriefReady\n/);
  for (const s of [text, mark]) assert.ok(s.includes("Status: Draft") && s.includes("Generated: ") && s.includes(brief.requestRef));
  assert.deepEqual([...mark.matchAll(/^## (.+)$/gm)].map(m => m[1]), ["Project Overview", "Goal", "Audience", "Deliverables", "Pages and Features", "Content", "Design", "Devices", "Deadline", "Budget", "Responsibilities", "Definition of Done", "Maintenance", "To Be Confirmed", "Not Wanted / Excluded", "Added by Us", "Deliverables Checklist"]);
});
test("confirmed, unclear, missing and excluded stay separate, quoted exactly", () => {
  assert.match(part(mark, "## Pages", "## Content"), /\*\*Confirmed\*\*[\s\S]*> menu page/);
  assert.doesNotMatch(part(mark, "## Goal", "## To Be"), /blog|gallery/);
  assert.match(part(mark, "## To Be", "## Not Wanted"), /not agreed[\s\S]*> .*blog/);
  assert.match(part(mark, "## Not Wanted", "## Added"), /gallery page/);
  assert.ok(part(mark, "## Audience", "## Deliverables").includes("**Missing**"));
  for (const q of [...brief.sections.flatMap(s => [...s.confirmed, ...s.unclear]), ...brief.exclusions].flatMap(e => e.evidence)) assert.ok(text.includes(`“${q.text}”`));
});
test("edits and notes are labelled, Unicode kept, Markdown escaped", () => {
  assert.ok(text.includes("Added by us (our wording): Menu — café <list>"));
  assert.ok(mark.includes("café \\<list\\>") && mark.includes("日本語") && mark.includes("  \\## Goal"));
});
test("checklist states are exported", () => {
  assert.equal(mark.match(/^- \[x\] /gm)!.length, 1);
  assert.equal(mark.match(/^- \[ \] /gm)!.length, generateDeliverablesChecklist(brief, requirements).length - 1);
  assert.match(text, /^\[COMPLETED\] /m);
  assert.match(text, /^\[PENDING\] /m);
});
test("a statement that is also ruled out is not exported as agreed", () => {
  const b = generateProjectBrief(analyzeRequest("We need online payments. We do not need online payments."));
  assert.doesNotMatch(part(md(b), "## Goal", "## To Be"), /online payments/);
  assert.match(part(md(b), "## To Be", "## Not Wanted"), /online payments/);
});
test("empty or invalid documents are refused; export mutates nothing", () => {
  assert.throws(() => txt(generateProjectBrief(analyzeRequest("Hello there, how are you doing today?"))), /nothing to copy/);
  assert.throws(() => txt({ ...brief, sections: [] }), /incomplete/);
  const before = JSON.stringify({ brief, data });
  txt(brief, data); md(brief, data);
  assert.equal(JSON.stringify({ brief, data }), before);
});
test("clipboard success and failure", async () => {
  let copied = "";
  assert.equal(await copyToClipboard(mark, { writeText: async t => { copied = t; } }), true);
  assert.equal(copied, mark);
  assert.equal(await copyToClipboard(mark, { writeText: async () => { throw new Error("denied"); } }), false);
  assert.equal(await copyToClipboard("  ", { writeText: async () => {} }), false);
});
