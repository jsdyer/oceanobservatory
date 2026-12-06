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

import {chartPoints, nearest, spacing} from "../web/model.mjs";
test("sparse but regular observations connect, missing values and long gaps break the line", () => {
  const rows = ["00:00","00:40","01:20","02:00","04:00","04:40"].map((time,i) =>
    ["2026-05-01T"+time+"Z",[i,i===2 ? null : i]]);
  const cadence = spacing({minutes:5,rows});
  assert.equal(cadence.minutes,40);
  const oxygen = chartPoints(rows,0,cadence);
  assert.deepEqual(oxygen.map(p=>p.join),[false,true,true,true,false,true]);
  assert.deepEqual(chartPoints(rows,1,cadence).map(p=>p.join),[false,true,false,false,true]);
  assert.equal(nearest(oxygen,chartTime("2026-05-01T03:29Z")),4);
  assert.equal(nearest([],0),-1);
  assert.deepEqual(chartPoints(rows.slice(3,5),0,cadence).map(p=>p.join),[false,false]);
});
test("occupied intervals tolerate clock jitter while preserving actual timestamps", () => {
  const rows=["00:00:01","00:09:59","00:10:01","00:15:01","00:25:01"].map(t=>["2026-01-01T"+t+"Z",[0]]);
  const points=chartPoints(rows,0,spacing({minutes:5,rows}));
  assert.deepEqual(points.map(p=>p.join),[false,true,true,true,false]);
  assert.equal(points[1].time-points[0].time,598000);
  assert.deepEqual(chartPoints(rows,1,spacing({minutes:5,rows})),[]);
});
test("unthinned deployments use elapsed time, including midnight and a lone reading", () => {
  const rows=["2026-01-01T23:30Z","2026-01-02T00:00Z","2026-01-02T02:00Z"].map(t=>[t,[0]]);
  assert.deepEqual(chartPoints(rows,0,spacing({minutes:0,rows})).map(p=>p.join),[false,true,false]);
  const single=rows.slice(0,1);
  assert.equal(chartPoints(single,0,spacing({minutes:0,rows:single}))[0].join,false);
});
