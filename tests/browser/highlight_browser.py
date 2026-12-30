"""Browser check for mouse and keyboard selection. Not part of `npm test`.
Needs Python Playwright. Run `npm run build && npx next start -p 3123`, then this file."""
from playwright.sync_api import sync_playwright

URL = "http://localhost:3123"
FILLER = "Our team has been talking about this for a while and wanted to write it all down.\n" * 25
REQUEST = ("Our goal is to increase online sales.\n" + FILLER +
           "We need a menu page, a contact form and maybe a blog later 🎉.\nWe do not need online payments.\n"
           "The deadline is 15 March 2027. The deadline is 20 April 2027.")


def marks(page):
    return page.locator("#original-request-text mark").all_text_contents()


def check(page, width):
    page.set_viewport_size({"width": width, "height": 800})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.evaluate("localStorage.clear()")
    page.reload()
    page.locator("textarea").fill(REQUEST)
    page.get_by_role("button", name="Review Request").click()
    box = page.locator("#original-request-text")
    box.wait_for()
    assert box.text_content() == REQUEST and marks(page) == []
    for summary in page.locator("li > details > summary").all():
        summary.click()

    deadline = page.get_by_role("button", name="Show in request: Deadline, requirement 1")
    deadline.focus()
    page.keyboard.press("Enter")
    page.wait_for_timeout(900)
    assert marks(page) == ["15 March 2027"], marks(page)
    assert box.text_content() == REQUEST
    inside = """() => { const m = document.querySelector('#original-request-text mark').getBoundingClientRect();
      const b = document.querySelector('#original-request-text').getBoundingClientRect();
      return m.top >= b.top - 1 && m.bottom <= b.bottom + 1 && m.top >= 0 && m.bottom <= innerHeight; }"""
    assert page.evaluate(inside), "highlight is not visible after scrolling"
    page.screenshot(path=f"/tmp/selected-{width}.png")

    page.get_by_role("button", name="Back to requirement").click()
    assert page.evaluate("document.activeElement.getAttribute('aria-pressed')") == "true"
    page.keyboard.press("Space")  # the same choice again clears it
    assert marks(page) == []

    page.get_by_role("button", name="Show in request: Deadline, requirement 2").focus()
    page.keyboard.press("Space")
    assert marks(page) == ["20 April 2027"]
    page.keyboard.press("Tab")  # on to that requirement's quotation
    page.keyboard.press("Enter")
    assert page.evaluate("document.activeElement.getAttribute('aria-pressed')") == "true"
    assert marks(page) == ["20 April 2027"]
    page.screenshot(path=f"/tmp/card-{width}.png")
    page.keyboard.press("Escape")
    assert marks(page) == []

    page.locator("button[aria-pressed]:has(span.sr-only)").first.click()
    assert len(marks(page)) == 1
    page.get_by_role("button", name="Clear highlight").click()
    assert marks(page) == [] and box.text_content() == REQUEST
    assert page.get_by_role("heading", name="Evidence Review").is_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "sideways scroll"
    assert not errors, errors
    print(f"OK at {width}px")


def assert_selected_is_readable(page, button):
    page.wait_for_timeout(300)  # let the colour transition finish
    style = button.evaluate("e => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]")
    assert style[0] == "rgb(255, 255, 255)" and style[1] == "rgb(23, 37, 84)", style


def check_filters(page, width):
    """Filters, summary cards, collapsing and navigation."""
    page.set_viewport_size({"width": width, "height": 800})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.evaluate("localStorage.clear()")
    page.reload()
    page.locator("textarea").fill(REQUEST)
    page.get_by_role("button", name="Review Request").click()
    cards = page.locator("li > details > summary h3")
    cards.first.wait_for(state="attached")
    everything = cards.all_text_contents()
    assert len(everything) == 12
    filters = page.get_by_role("group", name="Filter decisions by status")
    visible = lambda: [c.text_content() for c in cards.all() if c.is_visible()]
    total = 0
    for name in ("Confirmed", "Unclear", "Missing"):
        button = filters.get_by_role("button", name=name)
        count = int(button.text_content().split("(")[1].rstrip(")"))
        total += count
        button.click()
        shown = visible()
        assert len(shown) == count and shown == [c for c in everything if c in shown]
        assert page.get_by_text(f"Showing {count} of 12 decisions").is_visible()
        filters.get_by_role("button", name="All").click()
        page.get_by_role("button", name=f"{name}: {count} decision").click()
        assert button.get_attribute("aria-pressed") == "true" and visible() == shown
    assert total == 12
    everything_button = filters.get_by_role("button", name="All")
    everything_button.click()
    assert_selected_is_readable(page, everything_button)
    filters.get_by_role("button", name="All").click()
    assert visible() == everything

    # An open card stays open across filters; returning to a filtered-out one restores it.
    goal = page.locator("li > details").first
    goal.locator("summary").click()
    goal.get_by_role("button", name="Show in request").click()
    assert_selected_is_readable(page, goal.get_by_role("button", name="Shown in request"))
    filters.get_by_role("button", name="Missing").click()
    assert marks(page) == ["increase online sales"]
    page.get_by_role("button", name="Back to requirement").click()
    assert visible() == everything and goal.get_attribute("open") is not None
    goal.locator("summary").click()
    assert goal.get_attribute("open") is None

    # Returning to a conflict quotation reopens its collapsed section.
    section = page.locator("section[aria-labelledby=conflicts] > details")
    page.get_by_role("button", name="Highlight Deadline conflict 1, statement A").click()
    section.locator("> summary").click()
    assert section.get_attribute("open") is None
    page.get_by_role("button", name="Back to requirement").click()
    assert section.get_attribute("open") is not None
    assert "statement A" in page.evaluate("document.activeElement.textContent")

    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "sideways scroll"
    filters.scroll_into_view_if_needed()
    page.wait_for_timeout(600)
    page.screenshot(path=f"/tmp/filters-{width}.png")
    page.screenshot(path=f"/tmp/full-{width}.png", full_page=True)
    page.get_by_role("button", name="Previous").click()
    assert page.locator("textarea").input_value() == REQUEST
    page.get_by_role("button", name="Continue", exact=True).click()
    page.get_by_role("button", name="Continue to Project Brief").click()
    assert page.locator("#decisions").count() == 0
    assert not errors, errors
    print(f"Filters and navigation OK at {width}px")


def check_conflicts(page, width):
    """Conflicts, rejected suggestions and incomplete evidence. Suggestions are planted test data."""
    page.set_viewport_size({"width": width, "height": 800})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.evaluate("localStorage.clear()")
    page.reload()
    page.locator("textarea").fill("Launch the website by 15 January. Actually, it must be live by 10 January.")
    page.get_by_role("button", name="Review Request").click()
    page.get_by_text("No unsupported suggestions were detected.").wait_for()
    for letter, date in (("A", "by 15 January"), ("B", "by 10 January")):
        quote = page.get_by_role("button", name=f"Highlight Deadline conflict 1, statement {letter}")
        quote.focus()
        page.keyboard.press("Enter")
        assert marks(page) == [date], marks(page)
        assert quote.get_attribute("aria-pressed") == "true"
    page.get_by_role("button", name="Back to requirement").click()
    assert "statement B" in page.evaluate("document.activeElement.textContent")
    page.screenshot(path=f"/tmp/conflicts-{width}.png", full_page=True)

    def plant(script):
        page.evaluate("s => { const d = JSON.parse(localStorage.getItem('briefready:v1')); new Function('a', s)(d.analysis);"
                      " localStorage.setItem('briefready:v1', JSON.stringify(d)); }", script)
        page.reload()
        page.locator("#conflicts").wait_for()

    plant("a.rejectedSuggestions = [{id:'x1', decisionId:'pages_features', suggestion:'Add live chat', reason:'Unsupported requirement.'},"
          " {id:'x2', decisionId:'budget', suggestion:'Budget of $100'}]; a.conflicts[0].requirementIds.pop();")
    assert page.get_by_text("Rejected: not an accepted requirement").count() == 2
    assert page.get_by_text("Unsupported requirement.").is_visible()
    assert page.get_by_text("Supporting evidence could not be verified.").is_visible()
    assert page.get_by_text("Conflict evidence is incomplete and needs review.").is_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "sideways scroll"
    page.screenshot(path=f"/tmp/rejected-{width}.png", full_page=True)
    assert not errors, errors
    print(f"Conflicts and rejected OK at {width}px")


with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (1280, 768, 375, 320):
        check(browser.new_page(), width)
        check_conflicts(browser.new_page(), width)
        check_filters(browser.new_page(), width)
    browser.close()
