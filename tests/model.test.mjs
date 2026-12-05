import assert from "node:assert/strict";
import test from "node:test";
import { chartTime, csv, dayRows, extent } from "../web/model.mjs";

test("filters by observation day and keeps zero while excluding missing data", () => {
  const rows = [["2026-11-28T01:00Z", [0]], ["2026-11-28T02:00Z", [null]], ["2026-11-29T01:00Z", [5]]];
  assert.equal(dayRows({ rows }, "2026-11-28").length, 2);
  assert.deepEqual(extent(rows, 0), { min: 0, max: 5, count: 2 });
  assert.equal(extent(rows, 1), null);
});

test("preserves hour endings and raw observation columns", () => {
  assert.equal(chartTime("2026-11-28 HE 24"), Date.parse("2026-11-29T00:00:00Z"));
  assert.equal(chartTime("2026-11-28T09:12"), Date.parse("2026-11-28T09:12:00Z"));
  assert.match(csv([["2026-11-28 HE 24", [0]]], ["Load (MW)"]), /"2026-11-28 HE 24","0"$/);
});

import { comparison, readings } from "../web/model.mjs";

test("Celsius keeps missing readings absent and preserves the source Kelvin column", () => {
  const rows = [["a", [0,273.15]], ["b", [2,null]], ["c", [3,271.15]]];
  assert.deepEqual(readings(rows, "celsius").map(r => r[1][1]), [0,null,-2]);
  assert.equal(rows[0][1][1], 273.15);
});

test("shared dates compare only available oxygen and order deployments by depth", () => {
  const series = [89,9,50].map(depth => ({depth, rows: [["2026-01-01", [depth === 50 ? null : 0]], ["2026-01-02", [3]]]}));
  const rows = comparison(series,"2026-01-01");
  assert.deepEqual(rows.map(r => r.item.depth), [9,89]);
  assert.equal(rows[0].stats.max, 0);
  assert.equal(comparison(series,"").length, 3);
});
