"""Exercise the built tool at its normal project subpath."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import shutil
import tempfile
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def main():
    screenshots = ROOT / "browser-checks"
    screenshots.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        shutil.copytree(ROOT / "dist", Path(temporary) / ROOT.name)
        handler = partial(SimpleHTTPRequestHandler, directory=temporary)
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(executable_path=os.environ.get("COOLCODE_TEST_CHROMIUM"))
                page = browser.new_page(viewport={"width": 390, "height": 844})
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(f"http://127.0.0.1:{server.server_port}/{ROOT.name}/")
                page.locator("#calculator").wait_for()
                exercise(page)
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                assert not errors, errors
                page.screenshot(path=str(screenshots / "mobile.png"), full_page=True)
                browser.close()
        finally:
            server.shutdown()


def exercise(page):
    page.locator("#table tbody tr").first.wait_for()
    assert "73 m" in page.locator("#context").inner_text()
    page.select_option("#series", "scalar_1209225")
    assert "89 m" in page.locator("#context").inner_text()
    page.select_option("#metric", "1")
    assert "Water temperature" in page.locator("#caption").inner_text()
    assert "doi.org" in page.locator("#doi").get_attribute("href")
    page.select_option("#metric", "celsius")
    assert "°C" in page.locator("#caption").inner_text()
    page.select_option("#compare", "2026-10-01")
    assert page.locator("#sites a").count() >= 8
    page.get_by_role("link", name="Conception Bay", exact=False).first.click()
    page.locator("#context").filter(has_text="Conception Bay").wait_for()
    assert "no reported temperature" in page.locator("#method").inner_text()
    assert page.locator("#metric option").count() == 1
    assert "scalar_1218309.csv" in page.locator("#raw").get_attribute("href")
    assert "series=scalar_1218309" in page.locator("#share").get_attribute("href")
    page.select_option("#series", "scalar_1219826")
    assert "0.2581" in page.locator("#summary-text").inner_text()
    assert page.locator("#table tbody tr").count() == 288
    # The line changes only the visual guide. Source values and selected time survive.
    page.select_option("#series","scalar_1217928")
    assert "40 minutes" in page.inner_text("#range")
    assert page.is_checked("#connect")
    page.click("#high")
    assert "1.167 mL/L" in page.inner_text("#value")
    assert "01:21:20.638" in page.inner_text("#value")
    connected = page.locator("#plot").evaluate("c => c.toDataURL()")
    page.uncheck("#connect")
    assert page.locator("#plot").evaluate("c => c.toDataURL()") != connected
    assert "line=0" in page.url
    page.reload()
    page.locator("#reading").wait_for()
    assert not page.is_checked("#connect")
    assert "01:21:20.638" in page.inner_text("#value")
    page.press("#reading", "ArrowRight")
    assert "02:01:20" in page.inner_text("#value")
    page.check("#connect")
    page.locator("#plot").click(position={"x":68,"y":115})
    assert "00:01:20" in page.inner_text("#value")
    page.select_option("#series","scalar_1218784")
    assert "17:55" in page.inner_text("#range") and "18:09" in page.inner_text("#range")
    page.select_option("#series","scalar_1219826")
    with page.expect_download() as download:
        page.click("#export")
    assert download.value.suggested_filename.endswith("-observations.csv")



if __name__ == "__main__":
    main()
