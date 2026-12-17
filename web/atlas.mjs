import {periods, months, depths, places, size, readState, stateURL, gridCell, coordinate, series, difference, format, csv} from "./atlas-model.mjs";

const el = id => document.getElementById("atlas-"+id);
const state = readState(new URL(location.href).searchParams);
const base="./data/atlas/";
const limits=[3000,1000];
const cache = new Map();
let data, manifest, revision=0;
const name = () => state.field ? "Salinity" : "Temperature";
const units = () => state.field ? "" : " °C";
const periodName = () => months[state.month]+" · "+state.depth+" m";
const fieldColours=[[33,103,172],[101,183,219],[247,245,233],[239,173,86],[190,59,37]];

function options(id, entries) {
  el(id).replaceChildren(...entries.map(([v,s])=>new Option(s,String(v))));
}

function controls() {
  options("start", periods.slice(0,-1).map((p,i)=>[i,p]));
  options("end", periods.map((p,i)=>[i,p]).slice(1));
  options("month", months.map((m,i)=>[i,m]));
  options("depth", depths.map(d=>[d,d===0?"Surface":d+" m"]));
  options("place",[...places.map(([n],i)=>[i,n]),["point","Custom location"]]);
  for (const key of ["start","end","month","depth"]) {
    el(key).value = state[key];
    el(key).onchange = () => {
      state[key]=Number(el(key).value);
      if (state.start>=state.end) {
        if (key==="start") state.end=state.start+1;
        else state.start=state.end-1;
        el("start").value=state.start;
        el("end").value=state.end;
      }
      if (key==="month" || key==="depth") load();
      else render();
    };
  }
  el("place").onchange=() => {
    const p=places[el("place").value];
    if (p) choose(...p.slice(1));
    else { el("lat").focus(); el("lat").select(); }
  };
  el("coords").onsubmit=e=>{
    e.preventDefault();
    choose(el("lat").valueAsNumber,el("lon").valueAsNumber);
  };
  el("map").onclick=e=>{
    const r=el("map").getBoundingClientRect();
    choose(90-180*(e.clientY-r.top)/r.height,360*(e.clientX-r.left)/r.width-180);
  };
  for (const [i,k] of ["temp","salt"].entries()) {
    el(k).onclick=()=>{state.field=i;render();};
  }
  el("row").onclick=e=>{
    e.preventDefault();
    el("table").open=true;
    el("table").querySelector("summary").focus();
    el("table").scrollIntoView();
  };
  el("csv").onclick=()=>{
    const a=document.createElement("a");
    a.download="woa23-"+state.point.lat+"-"+state.point.lon+"-"+months[state.month]+"-"+state.depth+"m.csv";
    a.href=URL.createObjectURL(new Blob([csv(data,state,manifest.months[state.month].sources)],{type:"text/csv"}));
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  el("retry").onclick=load;
  new ResizeObserver(drawChart).observe(el("chart"));
}

function choose(lat,lon) {
  const point=gridCell(lat,lon);
  if (!point) return;
  state.point=point;
  render();
}

async function get(path) {
  const response=await fetch(base+path,{signal:AbortSignal.timeout(30000)});
  if (!response.ok) throw Error("Atlas request failed");
  return response;
}

async function load() {
  const token=++revision;
  data=null;
  el("results").hidden=true;
  el("retry").hidden=true;
  el("status").textContent="Loading "+periodName()+"…";
  try {
    manifest ??= await (await get("index.json")).json();
    if (token!==revision) return;
    if (manifest.edition!=="World Ocean Atlas 2023" ||
        manifest.periods.map(([,a,b])=>a+"–"+b).join()!==periods.join()) throw Error("Edition mismatch");
    const {file,sha256}=manifest.months[state.month].files[state.depth];
    if (!cache.has(file)) {
      const r=await get(file+"?v="+sha256.slice(0,10));
      const raw=await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
      if (token!==revision) return;
      if (raw.byteLength!==periods.length*size*4) throw Error("Bad length");
      if (globalThis.crypto?.subtle) {
        const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",raw));
        if (Array.from(digest,v=>v.toString(16).padStart(2,"0")).join("")!==sha256) throw Error("Bad checksum");
      }
      if (cache.size>=4) cache.delete(cache.keys().next().value);
      cache.set(file,new Uint16Array(raw));
    }
    if (token!==revision) return;
    data=cache.get(file);
    el("results").hidden=false;
    el("status").textContent="";
    render();
  } catch {
    if (token!==revision) return;
    el("results").hidden=true;
    el("retry").hidden=false;
    el("status").textContent="Could not open this atlas layer. Retry or choose another month or depth.";
  }
}

function drawMap() {
  const {point,start,end,field}=state;
  const limit=limits[field], ctx=el("map").getContext("2d");
  const image=ctx.createImageData(360,180);
  const a=size*(start*2+field), b=size*(end*2+field);
  for (let i=0;i<size;i++) {
    const x=data[a+i], y=data[b+i];
    if (x===65535 || y===65535) image.data.set([95,111,122,255],4*i);
    else {
      const pos=Math.max(0,Math.min(4,2+(y-x)*2/limit));
      const j=Math.min(3,Math.floor(pos)), t=pos-j;
      for(let k=0;k<3;k++) image.data[i*4+k]=fieldColours[j][k]*(1-t)+fieldColours[j+1][k]*t;
      image.data[4*i+3]=255;
    }
  }
  ctx.putImageData(image,0,0);
  el("map-label").textContent=name()+" change · "+periodName();
  el("low").textContent=(field?"Fresher ":"Cooler ")+(-limit/1000)+units();
  el("high").textContent=(field?"Saltier +":"Warmer +")+(limit/1000)+units();
  el("marker").style.left=(point.x+.5)/3.6+"%";
  el("marker").style.top=(point.y+.5)/1.8+"%";
}

function drawChart() {
  const canvas=el("chart"), w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w || !h || !data) return;
  const ds=window.devicePixelRatio||1;
  canvas.width=Math.round(w*ds); canvas.height=Math.round(h*ds);
  const ctx=canvas.getContext("2d");
  ctx.scale(ds,ds);
  const vs=series(data,state.point.index,state.field), values=vs.filter(Number.isFinite);
  ctx.font="12px system-ui"; ctx.fillStyle="#c7deea";
  if(!values.length) {
    ctx.fillText("No estimates here at this depth",5,h/2);
    return;
  }
  const min=Math.min(...values),max=Math.max(...values),pad=Math.max((max-min)*.18,10);
  const lo=min-pad,hi=max+pad;
  const x=i=>56+(w-76)*i/(periods.length-1),y=v=>21+(hi-v)*(h-55)/(hi-lo);
  ctx.strokeStyle="#466373";
  ctx.textAlign="right";
  for(let k=0;k<5;k++) {
    const value=lo+k*(hi-lo)/4;
    ctx.beginPath();ctx.moveTo(49,y(value));ctx.lineTo(w-4,y(value));ctx.stroke();
    ctx.fillText((value/1000).toFixed(hi-lo>100?2:3),44,y(value)+4);
  }
  ctx.textAlign="center";
  vs.forEach((v,i)=>{
    if (w>340 || i%2===0) ctx.fillText(periods[i].slice(0,4),x(i),h-12);
    if(v===null) return;
    if(i>0 && vs[i-1]!==null) {
      ctx.strokeStyle="#88c4dc";ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(x(i-1),y(vs[i-1]));ctx.lineTo(x(i),y(v));ctx.stroke();
    }
  });
  vs.forEach((v,i)=>{
    if(v===null) return;
    const comparison=i===state.start || i===state.end;
    ctx.fillStyle=comparison?"#71f4d0":"#bdcdd6";
    ctx.beginPath();ctx.arc(x(i),y(v),comparison?5:3,0,2*Math.PI);ctx.fill();
    if(comparison) {
      ctx.strokeStyle="#71f4d0";ctx.lineWidth=1;
      ctx.beginPath();ctx.arc(x(i),y(v),8,0,2*Math.PI);ctx.stroke();
    }
  });
}

function render() {
  const {point,start,end,month,field}=state;
  const selected=places.findIndex(([,lat,lon])=>point.index===gridCell(lat,lon).index);
  el("place").value=selected<0?"point":String(selected);
  el("lat").value=point.lat;
  el("lon").value=point.lon;
  const url=stateURL(state);
  el("share").href=url;
  el("plastics").href="?view=plastics&cell="+point.index;
  if(!document.getElementById("memory").hidden) history.replaceState(null,"",url);
  if(!data) return;
  const values=[series(data,point.index,0),series(data,point.index,1)];
  for(const [i,k] of ["temp","salt"].entries()) {
    const a=values[i][start], b=values[i][end], diff=difference(a,b);
    const button=el(k);
    button.setAttribute("aria-pressed",String(i===field));
    button.querySelector("strong").textContent=diff===null?"No pair":format(diff,true)+(i?"":" °C");
    button.querySelector("small").textContent=format(a)+" → "+format(b)+(i?"":" °C");
  }
  const missing=difference(values[field][start],values[field][end])===null;
  const summary=coordinate(point)+" · "+periodName()+" · "+periods[start]+" to "+periods[end];
  el("where").textContent=summary+(missing?" · No pair here. Try a shallower depth or move offshore.":"");
  el("chart-label").textContent=name()+units()+" · period start year";
  drawMap();
  drawChart();
  const sources=manifest.months[month].sources;
  el("table-note").textContent=summary+". Each value links to its NOAA CSV (.gz). Match the latitude and longitude row and the depth column. A dash means no estimate.";
  el("rows").replaceChildren(...periods.map((label,i)=>{
    const tr=document.createElement("tr"),th=document.createElement("th");
    th.scope="row";th.textContent=label;tr.append(th);
    if(i===start || i===end) tr.setAttribute("aria-current","true");
    for(let j=0;j<2;j++) {
      const a=document.createElement("a");
      a.href=sources[i*2+j].url;
      a.textContent=format(values[j][i]);
      a.setAttribute("aria-label",label+" "+(j?"salinity":"temperature")+" "+a.textContent+", NOAA file");
      a.referrerPolicy="no-referrer";
      tr.insertCell().append(a);
    }
    return tr;
  }));
}

controls();
load();
