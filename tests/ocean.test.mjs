import test from "node:test";
import assert from "node:assert/strict";
import {cell,selection,layer,mapURL,pointURL,parseValue,monthsBefore,frame,samples,csv} from "../web/ocean-model.mjs";

const state = selection(new URLSearchParams("lat=-15.3&lon=29.8&month=2025-11&quantity=PSAL&depth=100"),["2025-11","2025-12"]);

test("arbitrary point selections snap at the antimeridian and respect coverage",()=>{
  assert.deepEqual(state.point,cell(-15,30));
  assert.deepEqual(cell(0,180),cell(0,-180));
  assert.equal(cell(-77,-180).index,0);
  assert.equal(cell(89,179).index,samples-1);
  for (const [lat,lon] of [[-78,12],[90,12],[10,181],[null,Infinity]]) assert.equal(cell(lat,lon),null);
  const fallback = selection(new URLSearchParams("lat=0&lon=1000&depth=1000&month=1990-01&quantity=bad"),["2025-12"]);
  assert.equal(fallback.month,"2025-12");
  assert.equal(fallback.depth,1);
  assert.equal(fallback.quantity,"TEMP");
});

test("point and map target the same monthly field and depth",()=>{
  const point = new URL(pointURL(state)), tile = new URL(mapURL(state, 1));
  assert.equal(point.host, "wmts.marine.copernicus.eu");
  for (const [k,v] of Object.entries({layer:layer + "/PSAL", time:"2025-11-01T00:00:00Z", elevation:"-100"})) {
    assert.equal(point.searchParams.get(k),v);
    assert.equal(tile.searchParams.get(k),v);
  }
  const px = k => Number(point.searchParams.get(k));
  assert.equal(Math.round((px("tilecol")*256+px("i"))*180/8192-180),state.point.lon);
  assert.equal(Math.round(90-(px("tilerow")*256+px("j"))*180/8192),state.point.lat);
  assert.equal(monthsBefore("2025-01",1),"2024-12");
  assert.equal(monthsBefore("2025-02",12),"2024-02");
});

test("reject wrong coordinates, wrong units and nonnumeric values, preserve zero and missing",()=>{
  const datum = more => ({features:[{properties:{...state.point,datasetId:layer,variableId:"PSAL",units:"PSS-78",...more}}]});
  for (const value of [0,null,34.415]) assert.equal(parseValue(datum({value}),state),value);
  for (const bad of [{lat:0},{units:"°C"},{value:"bad"}]) assert.throws(()=> parseValue(datum({value:30,...bad}),state));
  const output = csv([["2025-11",null],["2025-12",0]],state);
  assert.match(output,/2025-11,-15,30,100,PSAL,PSS-78,,/);
  assert.match(output,/PSS-78,0.00,/);
  assert.match(output,/10.48670\/moi-00037/);
});

test("snapshot frame is month-major, then quantity and depth",()=>{
  const data = new Int16Array(samples*8);
  data[7*samples + state.point.index]=3441;
  assert.equal(frame(data,1,state)[state.point.index],3441);
  assert.equal(frame(data,0,state)[state.point.index],0);
  assert.throws(()=>frame(data,2,state));
});
