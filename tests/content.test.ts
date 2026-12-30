import { test } from "node:test";
import assert from "node:assert/strict";
import { detectContent, detectDeliverables, detectPagesAndFeatures, detectRequirements } from "../lib/detection";
import { isExactQuote } from "../lib/analysisResult";
import type { RequirementItem } from "../types/briefready";

type Detector = (request: string) => RequirementItem[];
const quotes = (items: RequirementItem[], status = "confirmed", type = "requirement") =>
  items.filter(i => i.status === status && i.type === type).map(i => i.evidence[0].text);
const expectConfirmed = (detector: Detector, request: string, expected: string[]) =>
  assert.deepEqual(quotes(detector(request)), expected, request);
const expectExcluded = (detector: Detector, request: string, expected: string[]) => {
  assert.deepEqual(quotes(detector(request), "confirmed", "exclusion"), expected, request);
  assert.deepEqual(detector(request).filter(i => i.type === "requirement"), [], request);
};

test("home, about and contact pages", () => {
  expectConfirmed(detectPagesAndFeatures, "We need a home page.", ["home page"]);
  expectConfirmed(detectPagesAndFeatures, "The website should have an About Us page.", ["About Us page"]);
  expectConfirmed(detectPagesAndFeatures, "Include a contact page.", ["contact page"]);
  expectConfirmed(detectPagesAndFeatures, "I want a separate services page.", ["services page"]);
});

test("multiple pages", () => {
  expectConfirmed(detectPagesAndFeatures, "We need a gallery page, a pricing page and an admissions page.", ["gallery page", "pricing page", "admissions page"]);
  expectConfirmed(detectPagesAndFeatures, "We need home, about and contact pages.", ["home", "about", "contact pages"]);
  expectConfirmed(detectPagesAndFeatures, "Pages:\n- Home page\n- Contact page", ["Home page", "Contact page"]);
});

test("contact form, payments, booking and blog", () => {
  expectConfirmed(detectPagesAndFeatures, "Please add a contact form.", ["contact form"]);
  expectConfirmed(detectPagesAndFeatures, "We need online payments.", ["online payments"]);
  expectConfirmed(detectPagesAndFeatures, "We want a booking system.", ["booking system"]);
  expectConfirmed(detectPagesAndFeatures, "The website should have a blog.", ["blog"]);
});

test("multiple features, each separate", () => {
  expectConfirmed(detectPagesAndFeatures, "Create a website with a home page, about page, contact form and image gallery.",
    ["home page", "about page", "contact form", "image gallery"]);
  expectConfirmed(detectPagesAndFeatures, "We need user registration, login functionality, a shopping cart, search functionality, a navigation menu and a customer dashboard.",
    ["user registration", "login functionality", "shopping cart", "search functionality", "navigation menu", "customer dashboard"]);
});

test("what users should be able to do", () => {
  expectConfirmed(detectPagesAndFeatures, "Customers should be able to book appointments online.", ["Customers should be able to book appointments"]);
  expectConfirmed(detectPagesAndFeatures, "Users should be able to search products and pay online.", ["Users should be able to search products", "pay online"]);
  assert.equal(detectPagesAndFeatures("We don't want visitors to have to log in.")[0]?.status, "unclear");
});

test("image and text requirements", () => {
  expectConfirmed(detectContent, "We need product photographs and videos.", ["product photographs", "videos"]);
  expectConfirmed(detectContent, "The website should have product descriptions.", ["product descriptions"]);
  expectConfirmed(detectContent, "We need written content and blog articles.", ["written content", "blog articles"]);
});

test("content supply is recorded only when stated", () => {
  const cases: [string, string, RegExp][] = [
    ["I will provide all the text.", "I will provide all the text", /client/],
    ["You need to arrange the product photographs.", "You need to arrange the product photographs", /asks you/],
    ["Both of us will prepare the content.", "Both of us will prepare the content", /both/],
  ];
  for (const [request, quote, note] of cases) {
    const [item] = detectContent(request);
    assert.equal(item?.evidence[0].text, quote);
    assert.match(item?.explanation ?? "", note);
  }
  assert.equal(detectContent("We need photos.")[0]?.explanation, undefined);
  expectConfirmed(detectContent, "I will provide the text and photos.", ["I will provide the text and photos", "I will provide the text"]);
});

test("existing content", () => {
  expectConfirmed(detectContent, "We already have the company brochure.", ["We already have the company brochure"]);
  const [item] = detectContent("Please migrate our existing blog posts.");
  assert.equal(item?.status, "confirmed");
  assert.match(item?.explanation ?? "", /moved across/);
});

test("refused features are exclusions only", () => {
  expectExcluded(detectPagesAndFeatures, "We don't need online payments.", ["don't need online payments"]);
  expectExcluded(detectPagesAndFeatures, "Do not include a login page.", ["Do not include a login page"]);
  expectExcluded(detectPagesAndFeatures, "No blog for the first version.", ["No blog for the first version"]);
  expectExcluded(detectPagesAndFeatures, "I don't want a booking system.", ["don't want a booking system"]);
  expectExcluded(detectPagesAndFeatures, "A blog is not required.", ["blog is not required"]);
  expectExcluded(detectContent, "We don't need any videos.", ["don't need any videos"]);
});

test("every item in a refused list is kept", () => {
  assert.equal(detectPagesAndFeatures("We don't need a blog or online payments.").length, 2);
  assert.equal(detectDeliverables("We don't need a logo or a brochure.").length, 2);
});

test("other people's features and existing ones are not requests", () => {
  for (const request of ["My competitor has a booking system, but I don't want one.", "Our competitors have online payments.", "We already have a contact form."]) {
    assert.deepEqual(detectPagesAndFeatures(request).filter(i => i.type === "requirement"), [], request);
  }
});

test("vague or uncertain wording is never Confirmed", () => {
  for (const request of [
    "Maybe we can add a blog later.", "Can we add a blog?", "If we need online payments, we will ask.",
    "I don't think we need a blog.", "Add a gallery.", "Our login page is broken.", "Don't forget the contact form.",
  ]) {
    const items = detectPagesAndFeatures(request);
    assert.ok(items.length > 0, request);
    assert.ok(items.every(i => i.status === "unclear"), request);
  }
  const mixed = detectPagesAndFeatures("We need a contact form and maybe a blog.");
  assert.deepEqual(quotes(mixed), ["contact form"]);
  assert.deepEqual(quotes(mixed, "unclear"), ["blog"]);
  assert.equal(detectContent("We don't have any photos.")[0]?.status, "unclear");
});

test("no duplicates within or across categories", () => {
  const repeated = detectPagesAndFeatures("We need a home page. The homepage should be included.");
  assert.equal(repeated.length, 1);
  assert.equal(repeated[0]?.evidence.length, 2);
  for (const request of ["We need a blog.", "We need a customer dashboard.", "Add an image gallery."]) {
    assert.equal(detectRequirements(request).length, 1, request);
  }
});

test("exact quotes and positions", () => {
  const request = "Hi 🎂!\r\nWe’ll send the product photos.\r\nWe don’t\u00a0need a “blog” or online payments.";
  const items = [...detectPagesAndFeatures(request), ...detectContent(request)];
  assert.ok(items.length >= 3);
  for (const quote of items.flatMap(i => i.evidence)) {
    assert.equal(request.slice(quote.start, quote.end), quote.text);
    assert.equal(isExactQuote(quote, request), true);
  }
  const [form] = detectPagesAndFeatures("Please add a contact form.");
  assert.deepEqual([form?.evidence[0].start, form?.evidence[0].end, form?.decisionId], [13, 25, "pages_features"]);
});

test("empty and irrelevant requests", () => {
  for (const request of ["", "  \n ", "Hello, hope you are well.", "We want to increase online bookings."]) {
    assert.deepEqual([...detectPagesAndFeatures(request), ...detectContent(request)], [], request);
  }
});

test("earlier detectors are not fed by the new ones", () => {
  expectConfirmed(detectDeliverables, "We need a website with a contact form.", ["website"]);
});
