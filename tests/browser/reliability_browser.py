"""Part 9B: damaged saved data and two open tabs. python3 tests/browser/reliability_browser.py http://localhost:3123"""
import copy, json, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1]; KEY = "briefready:v1"
with sync_playwright() as p:
    ctx = p.chromium.launch().new_context(permissions=["clipboard-read", "clipboard-write"])
    g = ctx.new_page(); errors = []; g.on("pageerror", lambda e: errors.append(str(e)[:120])); g.on("dialog", lambda d: d.accept())
    B = lambda page, n: page.get_by_role("button", name=n, exact=True)
    raw = lambda: g.evaluate(f"localStorage.getItem('{KEY}')")
    put = lambda v: (g.evaluate(f"v => localStorage.setItem('{KEY}', v)", v), g.reload(), g.locator("nav[aria-label=Workflow], [role=alert]").first.wait_for())
    g.goto(URL); g.locator("#req").fill("I need a website for my bakery. It should include a menu page and a contact form. No online payments for now.")
    B(g, "Review Request").click(); g.get_by_role("button", name="Continue to Project Brief").click()
    g.get_by_role("button", name="Edit Project Goal").click(); g.locator(".editor textarea").last.fill("note"); g.locator(".editor").get_by_role("button", name="Save").click()
    B(g, "Continue").click(); B(g, "Copy Questions").click(); g.wait_for_timeout(300)

    # A second tab, opened before newer work, must follow along instead of overwriting it.
    other = ctx.new_page(); other.goto(URL); other.locator("nav[aria-label=Workflow]").wait_for()
    B(g, "Continue").click(); g.locator("#reply").fill("We would also like a newsletter signup."); B(g, "Review Reply").click(); g.get_by_text("Reply saved").wait_for()
    other.wait_for_timeout(300); B(other, "Previous").click(); other.wait_for_timeout(300)
    d = json.loads(raw()); assert d["clientReplies"] and d["reply"].startswith("We would"), "stale tab overwrote the reply"
    other.close()

    B(g, "Previous").click(); B(g, "Continue").click(); B(g, "Continue to Changes").click(); B(g, "Accept").first.click(); g.wait_for_timeout(300)
    good = json.loads(raw()); assert good["reviews"] and good["history"] and not errors, errors

    g.evaluate(f"localStorage.setItem('{KEY}', '{{broken')"); g.reload(); g.get_by_text("Some saved data was damaged").wait_for()
    assert g.evaluate("Object.keys(localStorage).some(k => k.includes(':backup') && localStorage.getItem(k) === '{broken')")
    for key, value in [("request", None), ("checklist", "x"), ("frozenLists", [None]), ("frozenLists", [{"id": "a"}]), ("proposalSets", [None]),
                       ("clientReplies", [None]), ("questionEdits", [None]), ("addedByUs", [None]), ("lastApply", {})]:
        for step in (2, 3, 5):
            errors.clear(); put(json.dumps({**good, key: value, "step": step}))
            assert g.locator("nav[aria-label=Workflow]").count() == 1 and not errors, (key, value, step, errors)

    print("ok")
