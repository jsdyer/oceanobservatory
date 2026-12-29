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
                exercise_layers(page)
                exercise(page)
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                assert not errors, errors
                page.screenshot(path=str(screenshots / "mobile.png"), full_page=True)
                exercise_world(page, screenshots)
                exercise_waves(page, screenshots)
                exercise_history(page, screenshots)
                exercise_plastics(page, screenshots)
                assert not errors, errors
                browser.close()
        finally:
            server.shutdown()


def exercise_layers(page):
    root = page.url
    page.set_viewport_size({"width":320,"height":844})
    page.wait_for_selector("#layer-view")
    assert "4.5°C warmer" in page.inner_text("#profile-a")
    assert "9.1°C cooler" in page.inner_text("#profile-b")
    assert page.locator("#layer-link").bounding_box()["y"] < 740
    page.press("#layer-next","Enter")
    assert "Beaufort" in page.locator("#layer-site option:checked").inner_text()
    assert page.input_value("#layer-depth") == "500"
    assert "2.3°C warmer" in page.inner_text("#profile-a")
    page.select_option("#layer-a","1")
    page.reload()
    page.wait_for_selector("#layer-view")
    assert page.input_value("#layer-a") == "1"
    page.select_option("#layer-site","breton")
    assert "No comparison" in page.inner_text("#profile-a")
    page.click("#layers summary")
    assert page.locator("#layer-rows tr").count() == 12
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.select_option("#layer-depth","100")
    page.click("#profile-b a:last-of-type")
    page.locator("#atlas-where").filter(has_text="August · 100 m").wait_for()
    assert "45.5° N" in page.inner_text("#atlas-where")
    page.goto(root)
    page.set_viewport_size({"width":390,"height":844})


def exercise_plastics(page, screenshots):
    page.set_viewport_size({"width":390, "height":844})
    page.click("#plastics-link")
    page.locator("#mp-count").filter(has_text="16,183").wait_for(timeout=8000)
    assert "0.030111" in page.inner_text("#mp-reading")
    assert "10.214" in page.inner_text("#mp-pair")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.click("#mp-zoom")
    assert "2° grid" in page.inner_text("#mp-scale")
    page.click("#mp-map")
    assert "0276422-0001113" in page.inner_text("#mp-id")
    page.click("#mp-canada")
    assert "377 samples" in page.inner_text("#mp-count")
    assert "157 pellets" in page.inner_text("#mp-reading")
    assert not page.locator("#mp-history").is_visible()
    page.click("#mp-next")
    page.locator("#mp-list button").first.click()
    saved=page.inner_text("#mp-id")
    page.reload()
    page.locator("#mp-ready").wait_for()
    assert saved==page.inner_text("#mp-id")
    with page.expect_download() as download:
        page.click("#mp-csv")
    import csv
    with download.value.path().open() as f:
        rows=list(csv.reader(f))
    assert len(rows)==378 and all(len(r)==len(rows[0]) for r in rows)
    assert all(r[6]=="pieces/10 mins" and r[15]=="Canada" for r in rows[1:])
    page.click("#mp-nova")
    page.click("#mp-history")
    page.locator("#atlas-where").filter(has_text="May").wait_for()
    assert "42.5° N" in page.inner_text("#atlas-where")
    page.click("#atlas-plastics")
    page.locator("#mp-cell").filter(has_text="63.5° W").wait_for()
    page.click("#mp-reset")
    page.select_option("#mp-group","Ocean Sediment")
    assert "kg dry weight" in page.inner_text("#mp-reading")
    page.screenshot(path=str(screenshots/"plastics-mobile.png"),full_page=True)
    page.set_viewport_size({"width":1200,"height":900})
    page.click("#mp-arctic")
    assert "Arctic Ocean" in page.inner_text("#mp-place")
    page.screenshot(path=str(screenshots/"plastics-desktop.png"),full_page=True)
    page.route("**/plastics/records.gz",lambda route:route.fulfill(body="bad data"))
    page.reload()
    page.locator("#mp-retry").wait_for()
    assert not page.locator("#mp-ready").is_visible()
    page.unroute("**/plastics/records.gz")
    page.click("#mp-retry")
    page.locator("#mp-ready").wait_for()


def exercise_history(page, screenshots):
    """All controls read the same 1° data files as the deployed map."""
    page.click("#memory-link")
    page.locator("#atlas-temp").filter(has_text="+2.613").wait_for()
    assert "+0.654" in page.inner_text("#atlas-salt")
    bounds=page.locator("#atlas-map").bounding_box()
    assert abs(bounds["width"]-2*bounds["height"])<1
    assert "1955" in page.inner_text("#atlas-where")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.screenshot(path=str(screenshots / "history-mobile.png"), full_page=True)
    page.select_option("#atlas-place","1")
    assert "+0.811" in page.inner_text("#atlas-temp")
    page.click("#atlas-salt")
    page.select_option("#atlas-month","7")
    page.select_option("#atlas-depth","100")
    page.select_option("#atlas-start","2")
    page.select_option("#atlas-end","4")
    page.locator("#atlas-where").filter(has_text="July · 100 m").wait_for()
    assert page.locator("#atlas-salt").get_attribute("aria-pressed")=="true"
    page.click("#atlas-row")
    assert page.locator("#atlas-rows tr").count()==7
    assert "woa23_5564_s07an01" in page.locator("#atlas-rows tr:first-child a").last.get_attribute("href")
    with page.expect_download() as dl:
        page.click("#atlas-csv")
    assert "49.5,-128.5,100,July" in Path(dl.value.path()).read_text()
    url=page.url
    assert url==page.locator("#atlas-share").evaluate("a=>a.href")
    page.click("#canada-link")
    page.click("#memory-link")
    assert page.url==url
    page.set_viewport_size({"width":1280,"height":860})
    page.reload()
    page.locator("#atlas-where").filter(has_text="1975–1984 to 1995–2004").wait_for()
    page.screenshot(path=str(screenshots / "history-desktop.png"), full_page=True)
    page.fill("#atlas-lat","50.5")
    page.fill("#atlas-lon","-112.5")
    page.click("#atlas-coords button")
    assert "No pair" in page.inner_text("#atlas-where")
    box=page.locator("#atlas-map").bounding_box()
    page.mouse.click(box["x"]+box["width"]*0.15,box["y"]+box["height"]*0.5)
    assert "No pair" not in page.inner_text("#atlas-where")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def exercise_waves(page, screenshots):
    """Use the saved response schema so CI never sends visitor coordinates elsewhere."""
    import json
    from urllib.parse import parse_qs, urlsplit
    requests = []
    example = json.loads((ROOT / "web/data/wave-example.json").read_text())
    def marine(route):
        requests.append(route.request.url)
        headers = {"access-control-allow-origin": "*"}
        if len(requests) > 1:
            return route.fulfill(status=429, headers=headers, body="")
        data = example["forecasts"]
        data[0].update(latitude=-34, longitude=152.25)
        data[0]["hourly"]["wave_height"][0] = None
        route.fulfill(content_type="application/json", headers=headers, body=json.dumps(data))

    page.route("https://marine-api.open-meteo.com/**", marine)
    earlier = page.inner_text("#location")
    page.click("#waves-link")
    page.locator("#wave-result").wait_for()
    assert page.url.endswith("?view=waves") and not requests
    assert "Saved example" in page.inner_text("#wave-status")
    page.click("#wave-gap")
    assert "2.38 m higher" in page.inner_text("#wave-selected")
    page.press("#wave-hour", "ArrowRight")
    assert "21:00" in page.inner_text("#wave-selected")
    page.locator("#wave-chart").click(position={"x": 38, "y": 50})
    assert "0.62 m higher" in page.inner_text("#wave-selected")
    page.click("#wave-row-link")
    assert "2026-12-12 10:00" in page.inner_text("#wave-body [aria-current]")
    page.screenshot(path=str(screenshots / "waves-desktop.png"), full_page=True)
    page.set_viewport_size({"width": 360, "height": 820})
    page.select_option("#wave-a", "custom")
    page.fill("#lat-a", "-91")
    page.click("#wave-load")
    assert not requests
    page.fill("#lat-a", "-34.11")
    page.fill("#lon-a", "152.23")
    page.click("#wave-load")
    page.locator("#wave-status").filter(has_text="Forecast · retrieved").wait_for()
    args = parse_qs(urlsplit(requests[0]).query)
    assert len(requests) == 1 and args["latitude"][0].startswith("-34.11,")
    assert "152.25°" in page.inner_text("#wave-grid") and "No height" in page.inner_text("#height-a")
    assert "-34.11" not in page.url
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    page.screenshot(path=str(screenshots / "waves-mobile.png"), full_page=True)
    with page.expect_download() as csv:
        page.click("#wave-download")
    assert "ncep_gfswave025" in Path(csv.value.path()).read_text()
    with page.expect_download() as raw:
        page.click("#wave-json")
    assert json.loads(Path(raw.value.path()).read_text())["points"][0]["lat"] == -34.11
    page.click("#wave-load")
    page.locator("#wave-status").filter(has_text="request limit").wait_for()
    assert "previous result" in page.inner_text("#wave-status") and "47/48" in page.inner_text("#wave-grid")
    page.click("#world-link")
    assert earlier == page.inner_text("#location")
    page.click("#waves-link")
    assert page.input_value("#lat-a") == "-34.11" and len(requests) == 2
    page.reload()
    page.locator("#wave-result").wait_for()
    assert "Saved example" in page.inner_text("#wave-status") and len(requests) == 2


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
