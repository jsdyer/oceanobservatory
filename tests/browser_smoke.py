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
                exercise_world(page, screenshots)
                assert not errors, errors
                browser.close()
        finally:
            server.shutdown()


def exercise_world(page, screenshots):
    """Isolated fixture for the documented WMTS responses, never sent to the publisher."""
    import base64
    import json
    from urllib.parse import urlsplit, parse_qsl

    dataset = 'INSITU_GLO_PHY_TS_OA_NRT_013_002/cmems_obs-ins_glo_phy-temp-sal_nrt_oa_P1M_202603'
    values = ''.join(f'<Value>{year}-{month:02d}-01T00:00:00Z</Value>'
                     for year in (2024, 2025) for month in range(1, 13))
    layers = ''.join(f'<Layer><Identifier>{dataset}/{variable}</Identifier>'
                     f'<Dimension><Identifier>time</Identifier>{values}</Dimension></Layer>'
                     for variable in ('TEMP', 'PSAL'))

    def wmts(route):
        args = dict(parse_qsl(urlsplit(route.request.url).query))
        headers = {'access-control-allow-origin': '*'}
        if args['request'] == 'GetCapabilities':
            return route.fulfill(content_type='application/xml', headers=headers,
                                 body=f'<Capabilities>{layers}</Capabilities>')
        if args['request'] == 'GetTile':
            pixel = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')
            return route.fulfill(content_type='image/png', headers=headers, body=pixel)
        lon = round((int(args['tilecol'])*256 + int(args['i']))*180/8192 - 180)
        lat = round(90 - (int(args['tilerow'])*256 + int(args['j']))*180/8192)
        variable = args['layer'].split('/')[-1]
        units = 'degree_Celsius' if variable == 'TEMP' else 'PSS-78'
        value = None if lat == 53 and lon == -110 else 10 + int(args['time'][5:7]) / 10
        properties = dict(datasetId=dataset, variableId=variable, units=units, lat=lat, lon=lon, value=value)
        route.fulfill(content_type='application/json', headers=headers, body=json.dumps({'features':[{'properties':properties}]}))

    page.route("https://wmts.marine.copernicus.eu/**", wmts)
    earlier = page.input_value("#series")
    page.click("#world-link")
    page.locator("#current-value").filter(has_text="11.20 °C").wait_for()
    page.locator("#map-error").wait_for(state="hidden")
    page.fill("#latitude", "-32.2")
    page.fill("#longitude", "-55.3")
    page.click("#choose-point button")
    page.select_option("#quantity", "PSAL")
    page.select_option("#depth", "100")
    page.locator("#current-value").filter(has_text="11.20 PSS-78").wait_for()
    assert "32° S · 55° W · 100 m" in page.inner_text("#location")
    assert "lat=-32" in page.url and "lon=-55" in page.url
    page.click("#history-button")
    page.locator("#monthly").wait_for()
    assert page.locator("#monthly-rows tr").count() == 12
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    page.screenshot(path=str(screenshots / "world-mobile.png"), full_page=True)
    with page.expect_download() as download:
        page.click("#monthly-csv")
    assert "moi-00037" in Path(download.value.path()).read_text()
    page.click("#canada-link")
    assert page.input_value("#series") == earlier
    page.click("#world-link")
    assert "32° S · 55° W" in page.inner_text("#location")
    page.fill("#latitude", "53")
    page.fill("#longitude", "-110")
    page.click("#choose-point button")
    page.locator("#current-value").filter(has_text="No estimate here").wait_for()
    assert page.is_disabled("#history-button")
    assert not page.locator("#monthly").is_visible()
    page.set_viewport_size({"width": 1150, "height": 920})
    page.locator("#tiles").click(position={"x":200, "y":140})
    page.locator("#current-value").filter(has_text="PSS-78").wait_for()
    assert "53° N · 110° W" not in page.inner_text("#location")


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
