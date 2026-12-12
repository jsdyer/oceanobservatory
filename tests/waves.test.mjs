import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compare, forecastUrl, waveCSV} from "../web/wave-model.mjs";

const example = JSON.parse(readFileSync(new URL("../web/data/wave-example.json", import.meta.url)));

test("two offshore sites use one keyless request and the same NCEP model", () => {
  const {points, source} = example;
  assert.equal(forecastUrl(points), source);
  const custom = {lat:-36.123, lon:166.3};
  const url = new URL(forecastUrl([custom, points[1]], 72));
  assert.equal(url.searchParams.get("latitude"), "-36.123,44");
  assert.equal(url.searchParams.get("longitude"), "166.3,-63");
  assert.equal(url.searchParams.get("forecast_hours"), "72");
  for (const bad of [{lat:91, lon:0}, {lat:0, lon:-181}, {lat:"", lon:3}, {lat:NaN, lon:0}]) {
    assert.throws(() => forecastUrl([bad, custom]));
  }
});

test("saved heights, direction, period and largest absolute difference match the two records", () => {
  const {rows, biggest, sameGrid} = compare(example.forecasts);
  assert.equal(rows.length, 48);
  assert.equal(sameGrid, false);
  assert.equal(rows[0].difference, -0.62);
  assert.equal(rows[biggest].time, "2026-12-13T20:00");
  assert.equal(rows[biggest].difference, 2.38);
  assert.deepEqual(rows[biggest].readings[0], {height:3.58, period:13.65, direction:277});
});

test("missing values never become zero and ties go to the earliest matching UTC hour", () => {
  const data = structuredClone(example.forecasts);
  const [a,b] = data.map(site => site.hourly);
  a.wave_height.fill(null);
  b.wave_height.fill(0);
  assert.equal(compare(data).biggest, -1);
  a.wave_height[1] = 0;
  b.wave_height[1] = 2.1;
  a.wave_height[3] = 2.1;
  const result = compare(data);
  assert.equal(result.biggest, 1);
  assert.equal(result.rows[0].difference, null);
  assert.equal(result.rows[1].difference, -2.1);
  const csv = waveCSV({...example, ...result}).trim().split("\r\n");
  assert.equal(csv.length, result.rows.length * 2 + 1);
  assert.equal(csv[1].split(",")[6], "");
  assert.equal(csv[2].split(",")[6], "0");
  assert.match(csv[1], /ncep_gfswave025,NOAA NCEP GFS Wave/);
  data[1].latitude = data[0].latitude;
  data[1].longitude = data[0].longitude;
  assert.ok(compare(data).sameGrid);
});

test("reject mismatched hours, units, locations, UTC offsets and malformed series", () => {
  for (const edit of [
    site => site.hourly.time.shift(),
    site => site.hourly.time[0] = site.hourly.time[1],
    site => site.hourly_units.wave_height = "ft",
    site => site.hourly.wave_height[0] = -1,
    site => site.hourly.wave_period[0] = "4",
    site => site.hourly.wave_direction[0] = 361,
    site => site.hourly.wave_height.pop(),
    site => site.latitude = 125,
    site => site.location_id = 0,
    site => site.utc_offset_seconds = 3600,
  ]) {
    const data = structuredClone(example.forecasts);
    edit(data[1]);
    assert.throws(() => compare(data));
  }
});
