import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import {gunzipSync} from "node:zlib";
import {gridCell, readState, stateURL, series, difference, csv} from "../web/atlas-model.mjs";

const base=new URL("../web/data/atlas/",import.meta.url);
const manifest=JSON.parse(fs.readFileSync(new URL("index.json",base)));
function layer(month, depth) {
  const file=manifest.months[month].files[depth].file;
  const buffer=gunzipSync(fs.readFileSync(new URL(file,base)));
  return new Uint16Array(buffer.buffer, buffer.byteOffset, buffer.byteLength/2);
}
test("cell centres are north-first with wrapped antimeridian and invalid numbers rejected",()=>{
  assert.equal(gridCell(90,-180).index,0);
  assert.equal(gridCell(-90,179.99).index,64799);
  assert.equal(gridCell(89.5,180).index,0);
  assert.equal(gridCell(90.1,-100),null);
  assert.equal(gridCell(NaN,7),null);
});
test("new point, salt, month and depth round-trip in links",()=>{
  const q=readState(new URLSearchParams('lat=11.2&lon=90.3&month=7&depth=100&start=2&end=4&field=salt'));
  assert.equal(q.point.lat,11.5);
  assert.equal(q.point.lon,90.5);
  assert.equal(q.field,1);
  assert.deepEqual(readState(new URLSearchParams(stateURL(q))),q);
  const bad=readState(new URLSearchParams('lat=abc&lon=75&depth=10&month=13&start=3&end=1'));
  assert.equal(bad.end,6);
  assert.equal(bad.month,0);
  assert.equal(bad.point.lat,42.5);
});
test("offshore Nova Scotia matches WOA23 annual means, land and missing depths stay empty",()=>{
  const q=readState(new URLSearchParams()), surface=layer(0,0);
  const t=series(surface,q.point.index,0), s=series(surface,q.point.index,1);
  assert.deepEqual([t[0],t[6],s[0],s[6]],[10129,12742,32263,32917]);
  assert.equal(difference(t[0],t[6]),2613);
  assert.equal(difference(s[6],s[0]),-654);
  assert.equal(difference(null,0),null);
  assert.equal(difference(0,0),0);
  assert.ok(series(surface, gridCell(50.5,-112.5).index,0).every(v=>v===null));
  assert.equal(series(layer(0,500),gridCell(43.5,-63.5).index,1)[0],null);
  const text=csv(surface,q,manifest.months[0].sources);
  assert.match(text,/2015–2022,1955–1964,12.742,32.917,2.613,0.654,/);
  assert.ok(text.includes('woa23_B5C2_s00an01.csv.gz'));
  assert.equal(text.trim().split('\n').length,8);
});
