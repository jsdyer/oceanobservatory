import {types, examples, pageSize, count, coords, place, context, validate, selection,
  extent, nearest, csv} from "./plastics-model.mjs";
import {months, coordinate} from "./atlas-model.mjs";
const el = name => document.getElementById("mp-"+name);
const canvas = el("map");
const initial = new URLSearchParams(location.search);
let meta, data, selected, land, lakes, index, page;
let zoom=false;

function draw() {
  if(!selected?.matches.length || !canvas.clientWidth) return;
  const width=canvas.clientWidth, height=canvas.clientHeight, scale=window.devicePixelRatio||1;
  canvas.width=Math.round(width*scale);
  canvas.height=Math.round(height*scale);
  const ctx=canvas.getContext("2d");
  ctx.scale(scale,scale);
  ctx.fillStyle="#102942";
  ctx.fillRect(0,0,width,height);
  const {left,top,span}=extent(selected.matches[index],zoom);
  const u=width/span,v=2*height/span;
  ctx.save();
  ctx.translate(-u*left,-v*top);
  ctx.scale(u/100,v/100);
  ctx.fillStyle="#356673";
  ctx.fill(land,"evenodd");
  ctx.fillStyle="#102942";
  ctx.fill(lakes,"evenodd");
  ctx.restore();
  ctx.fillStyle="#beddeb25";
  const step=zoom?2:30;
  for(let i=0;i<360;i+=step) ctx.fillRect((i-left)*u,0,1,height);
  for(let i=0;i<180;i+=step) ctx.fillRect(0,(i-top)*v,width,1);
  const dot = (r, size) => {
    ctx.beginPath();
    ctx.arc((r[3]+180-left)*u,(90-r[2]-top)*v,size,0,Math.PI*2);
  };
  ctx.fillStyle="#ffcf6b";
  const radius=selected.matches.length>1000 && !zoom?1.35:2.5;
  let visible=0;
  for(const r of selected.matches) {
    if(r[3]+180<left || r[3]+180>left+span || 90-r[2]<top || 90-r[2]>top+span/2) continue;
    visible++;
    dot(r,radius);
    ctx.fill();
  }
  el("scale").textContent=count(visible)+" in view · "+step+"° grid";
  el("zoom").textContent=zoom?"World map":"Zoom to sample";
  el("zoom").setAttribute("aria-pressed",String(zoom));
  dot(selected.matches[index],7);
  ctx.lineWidth=5;
  ctx.strokeStyle="#112234";
  ctx.stroke();
  ctx.lineWidth=2.6;
  ctx.strokeStyle="white";
  ctx.stroke();
}

function showSample(i) {
  index=i;
  page=Math.floor(i/pageSize);
  const r=selected.matches[i], pellet=r[4]==="Nurdle Patrol";
  const [,ref,doi,kind,organization]=data.studies[r[10]];
  const [label,,unit]=types.get(r[4]);
  el("day").textContent=r[1]+" · "+label;
  el("place").textContent=place(r);
  el("coords").textContent=coords(r);
  el("reading").textContent=r[5]+" "+unit;
  const info=[r[8]];
  if(pellet) {
    info.push("NOAA standardized pellet count");
    if(r[17]!=null) info.push(r[17]+" min survey");
    if(r[18]!=null) info.push(r[18]+(r[18]==="1"?" volunteer":" volunteers"));
  } else {
    if(r[6]!=null) info.push("water depth sampled "+r[6]+" m");
    if(r[7]!=null) info.push("sediment depth sampled "+r[7]+" m");
    if(r[6]==null && r[7]==null) info.push("depth unavailable");
    info.push(r[9]!=null?"mesh "+r[9]+" mm":"no mesh size listed");
  }
  el("methods").textContent=info.join(" · ");
  el("study").href=doi;
  el("study").textContent=(ref==="Unpublished"?"Data record":ref)+" · "+organization;
  el("id").textContent=kind+" · NOAA "+r[0];
  el("history").hidden=r[19]==null || r[20]==null;
  el("pair").textContent=el("history").hidden?"No pair of historical surface temperatures for this 1° cell and month.":
    "Surface means in this 1° cell · "+r[19]/1000+" °C (1955–64) → "+r[20]/1000+" °C (2015–22).";
  el("history").href=context(r);
  el("history").textContent="See "+months[Number(r[1].slice(5,7))]+" temperature history";
  el("note").textContent="";
  const url=new URLSearchParams(selected.filters);
  url.set("sample",r[0]);
  el("share").href="?"+url;
  save(url);
  draw();
  list();
}
function save(url) {
  if(!document.getElementById("plastics").hidden) history.replaceState(null,"","?"+url);
}
function element(tag,text) {
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}
function list() {
  const start=page*pageSize;
  const {matches}=selected;
  el("list").replaceChildren(...matches.slice(start,start+pageSize).map((r,j)=>{
    const button=document.createElement("button");
    const location=element("span",place(r));
    location.append(element("small",coords(r)+" · "+r[8]+" · "+r[0]));
    button.append(element("span",r[1]),location,element("span",r[5]+" "+types.get(r[4])[2]));
    if(start+j===index) button.setAttribute("aria-current","true");
    button.onclick=()=>{
      showSample(start+j);
      el("pick").tabIndex=-1;
      el("pick").focus({preventScroll:true});
      el("pick").scrollIntoView({block:"center"});
    };
    return button;
  }));
  el("page").textContent=count(start+1)+"–"+count(Math.min(start+pageSize,matches.length))+" of "+count(matches.length);
  el("prev").disabled=page===0;
  el("next").disabled=start+pageSize>=matches.length;
}

function render(params) {
  selected=selection(data.rows,params);
  zoom=!!selected.cell;
  const {group,areas,methods,years,cell,matches,filters,warnings}=selected;
  const [label,,unit]=types.get(group);
  el("group").value=group;
  for(const [key,items,all] of [["area",areas,"All locations"],["year",years,"All years"],["method",methods,"All methods"]]) {
    el(key).replaceChildren(new Option(all,""), ...items.map(v=>new Option(v,v)));
    el(key).value=filters.get(key)||"";
  }
  el("warning").textContent=warnings.join(" ");
  el("cell").hidden=!cell;
  el("cell").textContent=cell?"Only the 1° ocean history cell centred at "+coordinate(cell)+". Clear filters for the full map.":"";
  const n=matches.length;
  const dates=n?[...new Set([matches[n-1][1],matches[0][1]])].join(" to "):"";
  el("count").textContent=[count(n)+(n===1?" sample":" samples"),label,unit,dates].filter(Boolean).join(" · ");
  el("results").hidden=!n;
  el("empty").hidden=!!n;
  if(n) showSample(selected.index);
  else save(filters);
}
el("zoom").onclick=()=>{zoom=!zoom;draw();};
canvas.onclick=e=>{
  const box=canvas.getBoundingClientRect();
  const i=nearest(selected.matches,e.clientX-box.left,e.clientY-box.top,box.width,box.height,extent(selected.matches[index],zoom));
  if(i<0) el("note").textContent="No dot close to that point. Try a gold dot or use the list.";
  else showSample(i);
};
window.addEventListener("resize",draw);
for(const key of ["group","area","method","year"]) el(key).onchange=()=>{
  const params=new URLSearchParams(selected.filters);
  if(key==="group") for(const k of ["area","year","method"]) params.delete(k);
  params.set(key,el(key).value);
  render(params);
};
for(const [name,preset] of Object.entries(examples)) el(name).onclick=()=>render(new URLSearchParams(preset));
el("reset").onclick=()=>render(new URLSearchParams({group:selected.group}));
for(const [id,step] of [["prev",-1],["next",1]]) el(id).onclick=()=>{
  page+=step;
  list();
  el("list").firstChild.focus();
};
el("csv").onclick=()=>{
  const raw=csv(selected.matches,data.studies,meta.edition);
  const file=URL.createObjectURL(new Blob([raw],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");
  a.download="noaa-microplastics-"+meta.edition+".csv";
  a.href=file;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(file),10000);
};
async function get(path) {
  const r=await fetch("./data/plastics/"+path,{cache:"no-cache"});
  if(!r.ok) throw Error("Unavailable data");
  return r;
}
async function load() {
  el("retry").hidden=true;
  el("status").textContent="Opening the saved NOAA observations…";
  try {
    const [info,file]=await Promise.all([get("index.json"),get("records.gz")]);
    meta=await info.json();
    const bytes=await new Response(file.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    if(globalThis.crypto?.subtle) {
      const hash=await crypto.subtle.digest("SHA-256",bytes);
      if([...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,"0")).join("")!==meta.sha256)
        throw Error("Wrong edition");
    }
    data=JSON.parse(new TextDecoder().decode(bytes));
    validate(meta,data);
    land=new Path2D(data.land);
    lakes=new Path2D(data.lakes);
    el("group").replaceChildren(...[...types].map(([key,[name]])=>new Option(name,key)));
    el("ready").hidden=false;
    el("status").textContent="";
    el("source").textContent=count(meta.count)+" observations across all sample types · "+meta.first+" to "+meta.last+
      " · NOAA layer dated "+meta.edition+" · retrieved "+meta.checked+".";
    render([...initial.keys()].some(k=>k!=="view")?initial:new URLSearchParams(examples.nova));
  } catch {
    el("ready").hidden=true;
    el("status").textContent="Could not open or verify the saved observations. Try again in a current browser or use the NOAA map below.";
    el("retry").hidden=false;
  }
}
el("retry").onclick=load;
load();
