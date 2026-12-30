"""Run against a started app: python3 tests/browser/reply_browser.py http://localhost:3123"""
import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    br = p.chromium.launch()
    for width, copy in ((1280, True), (375, False)):
        g = br.new_context(viewport={"width": width, "height": 800}, permissions=["clipboard-read", "clipboard-write"]).new_page()
        errors = []; g.on("pageerror", lambda e: errors.append(str(e))); g.on("dialog", lambda d: d.accept())
        B = lambda n: g.get_by_role("button", name=n, exact=True)
        g.goto(sys.argv[1]); g.locator("textarea").first.fill("We need a new website with a menu page. Make it modern.")
        B("Review Request").click(); B("Continue to Project Brief").click(); B("Continue").click()
        if copy: B("Copy Questions").click(); g.wait_for_timeout(300)
        B("Continue").click()
        assert g.get_by_role("heading", name="Review your client’s reply").is_visible()
        assert g.get_by_text("Questions and choices sent").count() == (1 if copy else 0)
        assert g.get_by_text("cannot be reliably matched").count() == (0 if copy else 1)
        assert B("Review Reply").is_disabled() and g.get_by_text("cannot be empty").is_visible()
        B("Try an Example Reply").click(); assert g.get_by_text("Sample data").is_visible()
        assert g.get_by_text("Reply saved").count() == 0
        g.locator("#reply").fill("  1B \n extra  "); B("Review Reply").click(); B("Review Reply").wait_for()
        g.get_by_text("Reply saved").wait_for(); g.reload(); g.get_by_text("Reply saved").wait_for()
        assert g.locator("#reply").input_value() == "  1B \n extra  "
        assert B("Continue to Changes").is_enabled()
        B("Previous").click(); B("Continue").click(); assert g.locator("#reply").input_value() == "  1B \n extra  "
        assert not g.evaluate("document.documentElement.scrollWidth > innerWidth") and not errors, errors
        print("ok", width)
    br.close()
# Numbered answer preview.
with sync_playwright() as p:
    br = p.chromium.launch()
    for width in (1280, 375):
        g = br.new_context(viewport={"width": width, "height": 800}, permissions=["clipboard-read", "clipboard-write"]).new_page()
        errors = []; g.on("pageerror", lambda e: errors.append(str(e))); g.on("dialog", lambda d: d.accept())
        B = lambda n: g.get_by_role("button", name=n, exact=True)
        g.goto(sys.argv[1]); g.locator("textarea").first.fill("We need a new website with a menu page. Make it modern.")
        B("Review Request").click(); B("Continue to Project Brief").click(); B("Continue").click()
        B("Copy Questions").click(); g.wait_for_timeout(300); B("Continue").click()
        brief = lambda: g.evaluate("JSON.stringify(JSON.parse(localStorage.getItem('briefready:v1')).projectBrief)")
        before = brief()
        g.locator("#reply").fill("1: Sell more cakes\n99A\nAlso add payments."); B("Review Reply").click(); B("Review Reply").wait_for()
        preview = g.get_by_role("region", name="Numbered answers")
        for text in ("Sell more cakes", "There is no question 99"):
            assert preview.get_by_text(text).first.is_visible(), text
        analysed = g.get_by_role("region", name="Other points in the reply")
        for title in ("Additional requirements", "Proposed changes", "New exclusions", "Reaffirmed requirements", "Conflicts", "Unclear responses", "Unrecognized text"):
            assert analysed.get_by_role("heading", name=title).is_visible(), title
        assert analysed.get_by_text("Also add payments.").is_visible()
        g.locator("#reply").fill("We now need online payments.\nWe no longer need the menu page."); B("Review Reply").click(); B("Review Reply").wait_for()
        assert analysed.get_by_text("online payments").first.is_visible()
        analysed.screenshot(path=f"/tmp/analysis-{width}.png")
        g.locator("#reply").fill("1: Sell more cakes\n99A\nAlso add payments."); B("Review Reply").click(); B("Review Reply").wait_for()
        g.reload(); preview.wait_for(); analysed.wait_for()
        g.locator("#reply").fill("1: Sell more cakes\n99A\nWe now need online payments.\nWe no longer need the menu page."); B("Review Reply").click(); B("Review Reply").wait_for()
        B("Continue to Changes").click()
        assert g.get_by_role("heading", name="Review proposed changes").is_visible()
        for text in ("Previous value", "Proposed new value", "Supporting evidence"):
            assert g.get_by_text(text).first.is_visible(), text
        for text in ("New requirement: Pages and features", "Removed requirement: Pages and features", "Client-selected answer: Goal", "Client wrote an answer to question 1", "Not specified."):
            assert g.get_by_text(text).first.is_visible(), text
        assert g.get_by_role("button", name="Accept", exact=True).count() > 0
        g.reload(); g.get_by_text("Waiting for review.").wait_for()
        assert brief() == before
        assert not g.evaluate("document.documentElement.scrollWidth > innerWidth") and not errors, errors
        g.screenshot(path=f"/tmp/changes-{width}.png", full_page=True)
        B("Previous").click()
        g.locator("#reply").fill("changed"); assert preview.count() == 0
        assert brief() == before
        assert not g.evaluate("document.documentElement.scrollWidth > innerWidth") and not errors, errors
        g.locator("#reply").fill("1: Sell more cakes\n99A\nAlso add payments."); B("Review Reply").click(); B("Review Reply").wait_for(); preview.screenshot(path=f"/tmp/preview-{width}.png")
        print("ok preview", width)
    br.close()
