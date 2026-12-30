import { test } from "node:test";
import assert from "node:assert/strict";
import { detectAudience, detectDeliverables, detectGoals, detectRequirements } from "../lib/detection";
import { createAnalysisResult, isExactQuote } from "../lib/analysisResult";
import { EXAMPLE } from "../lib/constants";
import type { RequirementItem } from "../types/briefready";

type Detector = (request: string) => RequirementItem[];
const quotes = (items: RequirementItem[], status = "confirmed", type = "requirement") =>
  items.filter(i => i.status === status && i.type === type).map(i => i.evidence[0].text);
const expectConfirmed = (detector: Detector, request: string, expected: string[]) =>
  assert.deepEqual(quotes(detector(request)), expected, request);
/** Nothing may be Confirmed for these. */
const expectNoneConfirmed = (detector: Detector, requests: string[]) => {
  for (const request of requests) assert.deepEqual(detector(request).filter(i => i.status === "confirmed"), [], request);
};

test("explicit project goals", () => {
  expectConfirmed(detectGoals, "I want to increase online sales.", ["increase online sales"]);
  expectConfirmed(detectGoals, "The website should help customers book appointments.", ["help customers book appointments"]);
  expectConfirmed(detectGoals, "We need to showcase our company portfolio.", ["showcase our company portfolio"]);
  expectConfirmed(detectGoals, "Create a website to promote our new product.", ["promote our new product"]);
});

test("explicit target audiences", () => {
  expectConfirmed(detectAudience, "The website is for students.", ["students"]);
  expectConfirmed(detectAudience, "Our main customers are working professionals.", ["working professionals"]);
  expectConfirmed(detectAudience, "We want to target parents with young children.", ["parents with young children"]);
  expectConfirmed(detectAudience, "This application is designed for small business owners.", ["small business owners"]);
});

test("explicit deliverables keep the client's words", () => {
  const cases: [string, string][] = [
    ["We need a website.", "website"],
    ["I need a mobile application.", "mobile application"],
    ["Please create a landing page.", "landing page"],
    ["We would like a company portfolio.", "company portfolio"],
    ["Can you build us an e-commerce website?", "e-commerce website"],
    ["We are looking for a logo design.", "logo design"],
    ["We need a website redesign.", "website redesign"],
    ["Please redesign our website.", "redesign our website"],
    ["Website redesign for our clinic.", "Website redesign"],
  ];
  for (const [request, expected] of cases) expectConfirmed(detectDeliverables, request, [expected]);
});

test("multiple deliverables", () => {
  expectConfirmed(detectDeliverables, "We need a website, a mobile app and a logo.", ["website", "mobile app", "logo"]);
  expectConfirmed(detectDeliverables, "We need a website for our bakery and a logo.", ["website", "logo"]);
  expectConfirmed(detectDeliverables, "We need:\n- a website\n- a brochure", ["website", "brochure"]);
});

test("multiple goals, separate from the deliverable", () => {
  const request = "I want a website to promote our services and generate more enquiries.";
  expectConfirmed(detectGoals, request, ["promote our services", "generate more enquiries"]);
  expectConfirmed(detectDeliverables, request, ["website"]);
});

test("audience that is not stated", () => expectNoneConfirmed(detectAudience, [
  "We need a new website with a contact page.",
  "Our customers are happy with our service.",
  "We want to attract more customers.",
]));

test("client identity is not the audience", () => expectNoneConfirmed(detectAudience, [
  "Build a website for my bakery.",
  "The website is for our dental clinic.",
  "I am a small business owner and I need a website.",
  "We are teachers. We need a logo.",
  "Please build a website for my client.",
]));

test("irrelevant text and existing things give nothing", () => {
  assert.deepEqual(detectRequirements("Hello, hope you are doing well. Talk soon!"), []);
  expectNoneConfirmed(detectDeliverables, [
    "We already have a website.",
    "Our website is very slow.",
    "I want to increase traffic to our website.",
    "We need a website designer.",
    "I need the website to be fast.",
  ]);
});

test("tentative wording, questions and options stay unclear", () => {
  for (const request of ["Maybe we need a mobile app.", "Do we need a mobile app?", "We need a website or a mobile app."]) {
    const items = detectDeliverables(request);
    assert.ok(items.length > 0, request);
    assert.ok(items.every(i => i.status === "unclear"), request);
  }
  const mixed = detectDeliverables("We need a website and maybe a mobile app.");
  assert.deepEqual(quotes(mixed), ["website"]);
  assert.deepEqual(quotes(mixed, "unclear"), ["mobile app"]);
});

test("conditions and doubts are never Confirmed", () => {
  for (const request of ["If we need a logo, we will tell you.", "I don't think we need an app.", "We might redesign our website later.", "We might need a brochure."]) {
    const items = detectDeliverables(request);
    assert.ok(items.length > 0, request);
    assert.ok(items.every(i => i.status === "unclear"), request);
  }
});

test("contrasts and reversed sentences", () => {
  expectConfirmed(detectAudience, "The app is for students, not teachers.", ["students"]);
  expectConfirmed(detectAudience, "Parents are our main users.", ["Parents"]);
  expectConfirmed(detectDeliverables, "We're a school looking for a new website.", ["new website"]);
  assert.deepEqual(quotes(detectDeliverables("We need a website, not an app."), "confirmed", "exclusion"), ["not an app"]);
});

test("things the client rules out are exclusions", () => {
  const items = detectDeliverables("We don't need a mobile app, just a website.");
  assert.deepEqual(quotes(items, "confirmed", "exclusion"), ["don't need a mobile app"]);
  assert.deepEqual(quotes(items), ["website"]);
  assert.deepEqual(quotes(detectGoals("We do not want to sell online."), "confirmed", "exclusion"), ["do not want to sell online"]);
});

test("duplicates become one requirement", () => {
  // Matched by both the "build" rule and the "need" rule.
  assert.equal(detectDeliverables("We need to build a website.").length, 1);
  const repeated = detectDeliverables("We need a website. Please build a website.");
  assert.equal(repeated.length, 1);
  assert.equal(repeated[0]?.evidence.length, 2);
  assert.equal(detectDeliverables("We need a booking website and a portfolio website.").length, 2);
});

test("exact quotes and positions, including special characters", () => {
  const request = "Hi 🎂!\r\n\r\nWe’re looking to promote our “Crumb & Co.” cakes.\r\nWe don’t need a mobile\u00a0app. It’s for café owners (and staff).";
  const items = detectRequirements(request);
  assert.ok(items.length >= 3);
  for (const quote of items.flatMap(i => i.evidence)) {
    assert.equal(request.slice(quote.start, quote.end), quote.text);
    assert.equal(isExactQuote(quote, request), true);
  }
  const app = detectDeliverables(request)[0]?.evidence[0];
  assert.equal(app?.text, "don’t need a mobile\u00a0app");
  assert.equal(app?.start, request.indexOf("don’t"));
  assert.equal(app?.end, request.indexOf("app.") + 3);
});

test("exact positions for a simple request", () => {
  const [goal] = detectGoals("I want to increase online sales.");
  assert.deepEqual([goal?.evidence[0].start, goal?.evidence[0].end, goal?.decisionId], [10, 31, "goal"]);
});

test("empty and blank requests", () => {
  for (const request of ["", "   \n\t ", "?!..."]) assert.deepEqual(detectRequirements(request), []);
});

test("different sentence structures", () => {
  expectConfirmed(detectGoals, "Our main goal is to get more bookings.", ["get more bookings"]);
  expectConfirmed(detectGoals, "Goal: increase sign-ups", ["increase sign-ups"]);
  expectConfirmed(detectAudience, "Target audience: students and teachers.", ["students and teachers"]);
  expectConfirmed(detectAudience, "We need an app for working parents.", ["working parents"]);
  expectConfirmed(detectDeliverables, "A logo is needed.", ["logo"]);
  expectConfirmed(detectDeliverables, "I'd like you to design a brochure.", ["brochure"]);
  expectConfirmed(detectDeliverables, "We want our website redesigned.", ["our website redesigned"]);
});

test("goals stated by the client's team", () =>
  expectConfirmed(detectGoals, "Our team wants to reduce phone calls and increase online bookings.", ["reduce phone calls", "increase online bookings"]));

test("same input gives the same output, with unique IDs", () => {
  const request = "We need a website and a logo to attract young families. The website is for parents.";
  const first = detectRequirements(request);
  assert.deepEqual(detectRequirements(request), first);
  const ids = first.flatMap(i => [i.id, ...i.evidence.map(e => e.id)]);
  assert.equal(new Set(ids).size, ids.length);
});

test("output fits the existing AnalysisResult model", () => {
  const result = createAnalysisResult({ request: EXAMPLE, requirements: detectRequirements(EXAMPLE), createdAt: "2026-01-01T00:00:00.000Z" });
  assert.equal(result.decisions.deliverables.status, "confirmed");
  // The example names a bakery but never says who the site is for.
  assert.equal(result.decisions.audience.status, "missing");
  assert.equal(result.decisions.goal.status, "missing");
});
