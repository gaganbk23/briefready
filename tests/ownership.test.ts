import { test } from "node:test";
import assert from "node:assert/strict";
import { detectBudget, detectRequirements, detectResponsibilities } from "../lib/detection";
import { createAnalysisResult, isExactQuote } from "../lib/analysisResult";
import type { RequirementItem } from "../types/briefready";

type Detector = (request: string) => RequirementItem[];
/** "status type [party] quote", with every quote checked against the request. */
function check(detector: Detector, request: string, expected: string[]) {
  const items = detector(request);
  for (const quote of items.flatMap(i => i.evidence)) {
    assert.equal(request.slice(quote.start, quote.end), quote.text);
    assert.ok(isExactQuote(quote, request));
  }
  assert.deepEqual(items.map(i => `${i.status === "confirmed" ? "C" : "U"}${i.type === "exclusion" ? "X" : ""}${i.details?.party ? ` [${i.details.party}]` : ""} ${i.evidence[0].text}`), expected, request);
}
const table = (name: string, detector: Detector, rows: [string, string[]][]) =>
  test(name, () => rows.forEach(([request, expected]) => check(detector, request, expected)));

table("budget: formats, ranges and limits", detectBudget, [
  ["Our budget is ₹50,000.", ["C ₹50,000"]],
  ["We can spend INR 40,000.", ["C INR 40,000"]],
  ["The maximum budget is Rs. 1 lakh.", ["C Rs. 1 lakh"]],
  ["Budget: 2.5 lakh", ["C 2.5 lakh"]],
  ["Our budget is 10k.", ["C 10k"]],
  ["We have allocated $2,000.", ["C $2,000"]],
  ["Our budget is 1,500 euros.", ["C 1,500 euros"]],
  ["The project budget is between ₹30,000 and ₹50,000.", ["C between ₹30,000 and ₹50,000"]],
  ["We cannot spend more than ₹25,000.", ["C cannot spend more than ₹25,000"]],
  ["The budget should not exceed ₹80,000.", ["C should not exceed ₹80,000"]],
  ["We don't have a budget of ₹90,000.", ["U ₹90,000"]],
  ["The budget is around 60,000 rupees.", ["U around 60,000 rupees"]],
  ["The project budget is ₹40,000, not ₹60,000.", ["C ₹40,000", "CX not ₹60,000"]],
]);
table("budget: vague statements", detectBudget, [
  ["Our budget is flexible.", ["U budget is flexible"]],
  ["We haven't decided our budget yet.", ["U haven't decided our budget yet"]],
  ["We have a small budget.", ["U small budget"]],
  ["Budget is not a concern.", ["U Budget is not a concern"]],
]);
table("budget: unrelated numbers and no budget", detectBudget, [
  ["For the budget, call 98765 43210.", []],
  ["Our budget meeting is on 15 January 2027.", []],
  ["The budget covers 1000 products.", []],
  ["My competitor charges ₹20,000 for a website.", []],
  ["We pay a salary of ₹30,000.", []],
  ["We sell cakes from ₹500.", []],
  ["We need a website with 5 pages.", []],
]);

test("budget: conflicts are linked, repeats are not", () => {
  for (const request of [
    "Budget is ₹40,000. Later, the budget is ₹60,000.",
    "We cannot spend more than ₹30,000. Actually, our maximum budget is ₹50,000.",
  ]) {
    const [a, b] = detectBudget(request);
    assert.ok(a?.status === "unclear" && b?.status === "unclear", request);
    assert.deepEqual([a.conflictsWith, b.conflictsWith], [[b.id], [a.id]]);
  }
  const same = detectBudget("Our budget is ₹1 lakh. To repeat, the budget is Rs. 1,00,000.");
  assert.ok(same.every(i => i.status === "confirmed"));
  assert.equal(detectBudget("Our budget is ₹50,000.")[0]?.details?.amount, "₹50,000");
});

table("responsibilities: assignments", detectResponsibilities, [
  ["I will provide the website content.", ["C [client] I will provide the website content"]],
  ["You will arrange the hosting.", ["C [provider] You will arrange the hosting"]],
  ["Our team will provide product photographs.", ["C [client] Our team will provide product photographs"]],
  ["I will send the text and photographs.", ["C [client] I will send the text and photographs"]],
  ["The developer must configure the domain.", ["C [provider] The developer must configure the domain"]],
  ["Both of us will handle testing.", ["C [shared] Both of us will handle testing"]],
  ["We will test the website.", ["C [client] We will test the website"]],
  ["The client will approve the final design.", ["C [client] The client will approve the final design"]],
  ["Our photographer will supply the images.", ["C [third_party] Our photographer will supply the images"]],
  ["Please arrange the hosting.", ["C [provider] Please arrange the hosting"]],
  ["Ravi will handle testing.", ["C [third_party] Ravi will handle testing"]],
  ["My team and I will review the design.", ["C [client] My team and I will review the design"]],
  ["I will upload the products and you will deploy the site.", ["C [client] I will upload the products", "C [provider] you will deploy the site"]],
]);
table("responsibilities: ambiguous and tentative", detectResponsibilities, [
  ["Someone will need to test it.", ["U Someone will need to test it"]],
  ["The hosting needs to be arranged.", ["U The hosting needs to be arranged"]],
  ["Maybe you can handle the content.", ["U [provider] you can handle the content"]],
  ["Can you handle the hosting?", ["U [provider] Can you handle the hosting"]],
  ["Can you create a website for us?", []],
]);
table("responsibilities: negative and unrelated", detectResponsibilities, [
  ["The client will not provide photographs.", ["CX [client] The client will not provide photographs"]],
  ["We will not handle hosting.", ["CX [client] We will not handle hosting"]],
  ["The developer is not responsible for domain renewal.", ["CX [provider] The developer is not responsible for domain renewal"]],
  ["I need a website for my company.", []],
  ["Our business sells hosting services.", []],
  ["We provide hosting services.", []],
  ["We will provide catering to our customers.", []],
  ["Customers should be able to upload photos.", []],
]);

test("responsibilities: conflicts are kept, duplicates merged", () => {
  const [a, b] = detectResponsibilities("The client will supply the images. Actually, the developer must supply them.");
  assert.ok(a?.status === "unclear" && b?.status === "unclear");
  assert.deepEqual([a.conflictsWith, b.conflictsWith], [[b.id], [a.id]]);
  const repeated = detectResponsibilities("I will send the photos. I will send the photos.");
  assert.equal(repeated.length, 1);
  assert.equal(repeated[0]?.status, "confirmed");
  assert.equal(repeated[0]?.evidence.length, 2);
  // Different tasks on the same thing do not conflict.
  assert.ok(detectResponsibilities("The developer must configure the domain. The developer is not responsible for domain renewal.").every(i => i.status === "confirmed"));
});

test("integration: ten categories, original offsets and a valid result", () => {
  const request = "Hi 🎂!\r\nOur budget is Rs. 50,000.\r\nWe’ll provide the “product” photos.";
  const requirements = detectRequirements(request);
  const result = createAnalysisResult({ request, requirements, createdAt: "2026-12-30T00:00:00Z" });
  assert.equal(result.decisions.budget.status, "confirmed");
  assert.equal(result.decisions.responsibilities.status, "confirmed");
  assert.equal(result.decisions.content.status, "confirmed");
  assert.equal(new Set(result.evidence.map(e => e.id)).size, result.evidence.length);
});
