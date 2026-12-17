import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {types, examples, context, selection, validate, nearest, extent, csv, cellFor} from "../web/plastics-model.mjs";
import {readState} from "../web/atlas-model.mjs";
const file = name => readFileSync(new URL("../web/data/plastics/"+name,import.meta.url));
const meta=JSON.parse(file("index.json"));
const data=JSON.parse(gunzipSync(file("records.gz")));
const select = params => selection(data.rows,new URLSearchParams(params));

test("groups separate water depth, beach and dry sediment, including zero results",()=>{
  validate(meta,data);
  let zeros=0;
  for(const [group] of types) {
    const result=select({group});
    assert.equal(result.matches.length,meta.groups[group]);
    assert.ok(result.matches.every(r=>r[4]===group));
    zeros+=result.matches.filter(r=>r[5]===0).length;
  }
  assert.equal(zeros,7150);
  assert.throws(()=>validate({...meta,count:0},data));
  assert.throws(()=>validate(meta,{...data,rows:[data.rows[0],data.rows[0]]}));
});
test("filter by labels, preserve standardized count, choose a year and method outside shortcuts",()=>{
  const {matches}=select(examples.canada);
  assert.equal(matches.length,377);
  assert.equal(matches[0][5],157);
  assert.deepEqual(matches[0].slice(19),[null,null]);
  const beyond=select({group:"Beach",year:"2023",method:"Stainless steel spatula"});
  assert.equal(beyond.matches[0][0],"0290791-0000015");
  assert.equal(select({group:"Ocean Surface",year:"1972",area:"Arctic Ocean"}).matches.length,0);
  assert.ok(select({sample:"missing",cell:"-1"}).warnings.length>=2);
});
test("ocean history uses the same month and cell and routes back to samples within its actual bounds",()=>{
  const {matches,index}=select(examples.nova);
  const row=matches[index], pt=cellFor(row);
  const state=readState(new URLSearchParams(context(row)));
  assert.deepEqual(state.point,pt);
  assert.equal(state.month,5);
  assert.equal(state.depth,0);
  assert.deepEqual(row.slice(19),[7503,10214]);
  assert.ok(select({cell:pt.index,group:row[4]}).matches.includes(row));
  assert.ok(select({cell:pt.index}).matches.every(r=>cellFor(r).index===pt.index));
});
test("nearest dot tracks map zoom and ignores empty water",()=>{
  const row=data.rows[0];
  assert.equal(nearest([row],180,90,360,180,extent(row,true)),0);
  assert.equal(nearest([row],0,0,360,180),-1);
});
test("CSV includes source units, CSV-safe labels, nulls, and real zero values",()=>{
  const row=select(examples.canada).matches[0].slice();
  row[16]='=text("no")';
  row[5]=0;
  const text=csv([row],data.studies,meta.edition);
  assert.ok(text.includes('"0","pieces/10 mins"'));
  assert.ok(text.includes("'=text("));
  assert.ok(text.endsWith('"'+meta.edition+'","",""\r\n'));
});
