"""Part 9A end-to-end run. Start the app, then: python3 tests/browser/e2e_bakery.py http://localhost:3123"""
import json, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1]
REQUEST = ("I need a website for my bakery. It should include a menu page and a contact form. No online payments for now. "
           "Maybe we can add a blog later. I will provide the menu text and photographs. Please make the design modern. We need it live quickly.")
REPLY = "1: Get more cake orders\n2A\n99A\nWe would also like a newsletter signup.\nWe now need online payments.\nWe no longer need the contact form.\nThanks!"
failures = []

def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  -> {detail}"))
    if not ok: failures.append(name)

with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (1280, 375):
        print(f"--- width {width}")
        ctx = browser.new_context(viewport={"width": width, "height": 800}, permissions=["clipboard-read", "clipboard-write"])
        g = ctx.new_page(); errors = []; dialogs = []
        g.on("pageerror", lambda e: errors.append(str(e)))
        g.on("console", lambda m: m.type == "error" and "ERR_NAME_NOT_RESOLVED" not in m.text and errors.append(m.text))
        g.on("dialog", lambda d: (dialogs.append(d.message), d.accept()))
        B = lambda n: g.get_by_role("button", name=n, exact=True)
        data = lambda: g.evaluate("JSON.parse(localStorage.getItem('briefready:v1'))")
        clip = lambda: g.evaluate("navigator.clipboard.readText()")
        def reload():
            before = data(); g.reload(); g.locator("nav[aria-label=Workflow]").wait_for(); g.wait_for_timeout(250)
            after = data()
            for k in ("request", "step", "addedByUs", "checklist", "frozenLists", "clientReplies", "reviews", "history", "applications"):
                if before[k] != after[k]: check(f"refresh keeps {k} at step {before['step'] + 1}", False, f"{str(before[k])[:80]} != {str(after[k])[:80]}")
        g.goto(URL); box = g.locator("#req"); go = B("Review Request")
        # Step 1
        check("empty rejected", go.is_disabled())
        box.fill("      \n    "); check("whitespace rejected", go.is_disabled() and g.get_by_text("only spaces").is_visible())
        box.fill("a" * 5000); check("5000 accepted", go.is_enabled() and g.get_by_text("5,000 / 5,000").is_visible())
        box.fill("a" * 5001); check("5001 rejected", go.is_disabled() and g.get_by_text("Too long by 1").is_visible())
        box.fill(""); B("Try an Example").click(); check("example fills box", len(box.input_value()) > 50)
        box.fill(REQUEST); check("counter", g.get_by_text(f"{len(REQUEST)} / 5,000").is_visible()); reload()
        go.click(); g.get_by_role("heading", name="Evidence Review").wait_for()
        # Step 2
        d = data(); check("original unchanged", d["request"] == REQUEST == g.locator("#original-request-text").text_content())
        cards = g.locator("li > details > summary h3"); check("12 decisions", cards.count() == 12, cards.count())
        filters = g.get_by_role("group", name="Filter decisions by status")
        counts = {n: int(filters.get_by_role("button", name=n).text_content().split("(")[1].rstrip(")")) for n in ("Confirmed", "Unclear", "Missing")}
        check("status counts total 12", sum(counts.values()) == 12, counts); print("     counts:", counts)
        quotes = [q for r in d["analysis"]["requirements"] for q in r["evidence"]]
        check("quotation positions exact", all(REQUEST[q["start"]:q["end"]] == q["text"] for q in quotes))
        for details in g.locator("li > details").all(): details.evaluate("e => e.open = true")
        buttons = g.locator("li > details button:has(span.sr-only)"); bad = []
        for i in range(buttons.count()):
            buttons.nth(i).click(); shown = buttons.nth(i).locator("span.block").first.text_content().strip("“”")
            marked = "".join(g.locator("#original-request-text mark[data-active]").all_text_contents())
            if marked != shown: bad.append((shown, marked))
        check(f"{buttons.count()} quotation clicks highlight the right text", buttons.count() > 0 and not bad, bad)
        B("Clear highlight").click(); check("highlight cleared", g.locator("#original-request-text mark").count() == 0)
        check("exclusion shown", g.get_by_text("No online payments for now").count() > 0)
        reload()
        # Step 3
        g.get_by_role("button", name="Continue to Project Brief").click()
        titles = g.locator("article .doc-heading h3").all_text_contents(); check("12 brief sections in order", [t.split(".")[0] for t in titles] == [str(i) for i in range(1, 13)], titles)
        check("unresolved labelled", g.get_by_text("To be confirmed").count() > 0)
        check("exclusion separate", "No online payments for now" in g.locator("section.excluded").text_content())
        g.get_by_role("button", name="Edit Project Goal").click(); ed = g.locator(".editor textarea").last
        ed.fill("cancel me"); g.locator(".editor").get_by_role("button", name="Cancel").click(); check("cancel discards", not data()["addedByUs"])
        g.get_by_role("button", name="Edit Project Goal").click(); g.locator(".editor textarea").last.fill("Internal goal note"); g.locator(".editor").get_by_role("button", name="Save").click()
        check("save stores note as ours", data()["addedByUs"][0]["text"] == "Internal goal note")
        boxes = g.locator(".checklist input[type=checkbox]"); names = g.locator(".checklist .check-label span.min-w-0").all_text_contents()
        print("     checklist:", names); check("checklist has confirmed work", "menu page" in names and "blog" not in names, names)
        boxes.nth(names.index("menu page")).check(); boxes.nth(names.index("contact form")).check()
        check("completion updates", f"{2} completed" in g.locator(".checklist [role=status]").text_content())
        for fmt, mark in (("Text", "PROJECT BRIEF"), ("Markdown", "# Project Brief")):
            B(f"Copy as {fmt}").click(); g.wait_for_timeout(200); text = clip(); check(f"copy as {fmt}", mark in text and "Internal goal note" in text, text[:80])
        reload(); check("ticks survive refresh", g.locator(".checklist input:checked").count() == 2)
        # Step 4
        B("Continue").click(); shown_q = g.locator(".question h3").all_text_contents()
        numbers = [t.split(".")[0] for t in shown_q]; check("sequential numbering", numbers == [str(i + 1) for i in range(len(numbers))], numbers)
        g.get_by_role("button", name="Edit question 1", exact=True).click()
        g.get_by_label("Question wording").fill("What should the website achieve?"); g.locator("[data-editing]").get_by_role("button", name="Save").click()
        B("Copy Questions").click(); g.wait_for_timeout(300); first = clip(); frozen = data()["frozenLists"]
        check("first copy freezes edited list", len(frozen) == 1 and "What should the website achieve?" in first)
        check("copy matches snapshot", all(f"{q['number']}. {q['text']}" in first for q in frozen[0]["questions"]))
        B("Copy Questions").click(); g.wait_for_timeout(300); check("repeat copy identical", clip() == first and data()["frozenLists"] == frozen)
        g.get_by_role("button", name="Start New Question List").click(); g.get_by_role("button", name="Edit question 1", exact=True).click()
        g.get_by_label("Question wording").fill("Draft only wording"); g.locator("[data-editing]").get_by_role("button", name="Save").click()
        check("draft edit leaves snapshot", data()["frozenLists"] == frozen); B("Back to finalized list").click(); reload()
        check("snapshot survives refresh", data()["frozenLists"] == frozen)
        # Step 5
        B("Continue").click(); check("empty reply rejected", B("Review Reply").is_disabled())
        B("Try an Example Reply").click(); check("example reply", g.get_by_text("Sample data").is_visible())
        g.locator("#reply").fill(REPLY); B("Review Reply").click(); g.get_by_text("Reply saved").wait_for()
        d = data(); check("reply text preserved", d["clientReplies"][0]["text"] == REPLY and d["replySnapshotId"] == frozen[0]["id"])
        main = g.locator("main").text_content()
        check("invalid number flagged", "There is no question 99" in main); check("unrecognized kept", "Thanks!" in main)
        reload(); check("reply survives refresh", g.locator("#reply").input_value() == REPLY)
        # Step 6
        B("Continue to Changes").click(); g.locator("li.change").first.wait_for()
        cards6 = g.locator("li.change"); titles = [c.locator("h3").text_content() for c in cards6.all()]; print("     proposals:", titles)
        check("pending not applied", not data()["applications"])
        card = lambda text: g.locator("li.change", has_text=text).first
        conflict = card("Proposed new valueClient’s reply: “online payments”")
        check("conflict visible and not acceptable", conflict.get_by_role("button", name="Accept").is_disabled())
        card("“newsletter signup”").get_by_role("button", name="Accept").click()
        card("Client-selected answer: Goal").get_by_role("button", name="Reject").click()
        conflict.get_by_role("button", name="Needs clarification").click()
        check("removal is a conflict and cannot be accepted", card("Removed requirement").get_by_role("button", name="Accept").is_disabled())
        card("Client-selected answer: Pages and features").get_by_role("button", name="Accept").click()
        n = len(data()["history"]); check("actions recorded with values and times", n == 4 and all(h["at"] and h["previousValue"] and h["proposedValue"] for h in data()["history"]), n)
        old = data()["history"]
        card("Client-selected answer: Goal").get_by_role("button", name="Change decision").click()
        card("Client-selected answer: Goal").get_by_role("button", name="Reject").click()
        check("history is append-only", data()["history"][:4] == old and len(data()["history"]) == 6)
        hist = g.get_by_role("group", name="Filter history")
        for name, want in (("Accepted", 2), ("Rejected", 2), ("Needs Clarification", 1), ("Other Review Activity", 1)):
            hist.get_by_role("button", name=name).click(); check(f"history filter {name}", g.locator(".timeline-item").count() == want, g.locator(".timeline-item").count())
        g.locator(".timeline-item summary").first.click(); hist.get_by_role("button", name="All Activity").click()
        for name, want in (("Accepted", 2), ("Rejected", 1), ("Needs clarification", 1)):
            g.get_by_role("group", name="Filter by review status").get_by_role("button", name=name).click(); check(f"status filter {name}", cards6.count() == want, cards6.count())
        reload(); check("decisions and history survive refresh", len(data()["reviews"]) == 4 and len(data()["history"]) == 6)
        B("Apply Approved Changes").click(); g.locator("article").wait_for()
        d = data(); check("only accepted applied", len(d["applications"]) == 2, len(d["applications"]))
        names = g.locator(".checklist .check-label span.min-w-0").all_text_contents(); print("     checklist after apply:", names)
        check("new deliverable added once", names.count("newsletter signup") == 1, names); check("unapproved removal leaves deliverable", "contact form" in names, names)
        check("unchanged tick kept", g.locator(".checklist input:checked").count() == 2)
        check("progress counts active items", f"{len(names)} active, 2 completed" in g.locator(".checklist [role=status]").text_content())
        check("original request unchanged", d["request"] == REQUEST); check("previous values in history", any(h["action"] == "applied" and h["previousValue"] for h in d["history"]))
        reload(); check("no duplicates after refresh", g.locator(".checklist .check-label span.min-w-0").all_text_contents() == names)
        nav = lambda i: (g.locator(".step-toggle").click() if width < 800 and g.locator(".step-toggle").is_visible() else None, g.locator("#workflow-steps button").nth(i).click())
        nav(5); check("cannot apply twice", B("Apply Approved Changes").is_disabled())
        # Editing a saved reply must not duplicate applied work
        nav(4); g.locator("#reply").fill("Hello. " + REPLY); B("Review Reply").click(); g.get_by_text("Reply saved").wait_for(); B("Continue to Changes").click()
        again = card("“newsletter signup”").get_by_role("button", name="Accept")
        check("duplicate suggestion cannot be accepted", again.is_disabled() and g.get_by_text("already in the brief").is_visible())
        if B("Apply Approved Changes").is_enabled(): B("Apply Approved Changes").click()
        nav(2); names2 = g.locator(".checklist .check-label span.min-w-0").all_text_contents()
        check("edited reply does not duplicate", names2.count("newsletter signup") == 1 and len(data()["applications"]) == 2, names2)
        for i in (0, 1, 3, 4, 5, 2): nav(i)
        check("navigation keeps data", len(data()["applications"]) == 2 and len(data()["frozenLists"]) == 1 and data()["clientReplies"])
        # Editing the request invalidates old results
        nav(0); box.fill(REQUEST + " The colours should be warm.")
        d = data(); check("edit invalidates analysis", d["analysis"] is None and d["projectBrief"] is None and d["reached"] == 0)
        check("edit keeps notes, lists, replies, history", bool(d["addedByUs"] and d["frozenLists"] and d["clientReplies"] and d["history"] and d["checklist"]))
        go.click(); g.get_by_role("button", name="Continue to Project Brief").click()
        check("old applications not replayed", "newsletter signup" not in g.locator("article").text_content())
        check("no horizontal scroll", not g.evaluate("document.documentElement.scrollWidth > innerWidth"))
        g.get_by_role("button", name="Clear").first.click(); g.locator("dialog[open]").get_by_role("button", name="Cancel").click(); check("cancel clear keeps data", data()["request"].startswith("I need"))
        check("no page or console errors", not errors, errors[:3])
        ctx.close()
    browser.close()
print("failures:", len(failures)); sys.exit(1 if failures else 0)
