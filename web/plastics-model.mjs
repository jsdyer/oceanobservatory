import {gridCell, periods, stateURL} from "./atlas-model.mjs";

// [label, source unit, readable unit, source medium]. Never aggregate concentrations.
export const types = new Map([
  ["Ocean Surface", ["Surface water","pieces/m3","pieces per m³","Ocean water"]],
  ["Ocean Subsurface", ["Subsurface water","pieces/m3","pieces per m³","Ocean water"]],
  ["Beach", ["Beach","pieces/m3","pieces per m³","Beach"]],
  ["Ocean Sediment", ["Seabed sediment","pieces kg-1 d.w.","pieces per kg dry weight","Ocean sediment"]],
  ["Nurdle Patrol", ["Nurdle Patrol","pieces/10 mins","pellets per 10 minutes","Nurdle Patrol"]]
]);
export const examples = {
  nova: {sample:"0276422-0001113"},
  canada: {group:"Nurdle Patrol", area:"Canada"},
  arctic: {group:"Ocean Subsurface", area:"Arctic Ocean"}
};
export const pageSize = 8;
export const count = n => n.toLocaleString("en-CA");
export const coords = r => [r[2]+"°",r[3]+"°"].join(", ");
export const place = r => [...new Set([r[16],r[15],r[14],r[13],r[12],r[11]]
  .filter(v=>v && v!=="Not Applicable").map(v=>v.trim()))].join(" · ") || "Unlabelled site";
export const cellFor = r => gridCell(r[2],r[3]);
export function context(r) {
  return stateURL({point:cellFor(r), start:0, end:periods.length-1,
    month:Number(r[1].slice(5,7)), depth:0, field:0});
}
export function validate(meta, data) {
  const groups = new Map([...types.keys()].map(k=>[k,0]));
  const ids = new Set();
  for(const r of data.rows) {
    if(!groups.has(r[4]) || !cellFor(r) || ids.has(r[0]) || !Number.isFinite(r[5]) || r[5]<0 ||
       !data.studies[r[10]]?.[2]?.startsWith("https://doi.org/10.")) throw Error("Invalid sample");
    ids.add(r[0]);
    groups.set(r[4], groups.get(r[4])+1);
  }
  if(meta.schema!==1 || !data.land || !data.lakes || meta.count!==ids.size ||
     data.rows[0][1]!==meta.last || data.rows.at(-1)[1]!==meta.first ||
     [...groups].some(([key,n])=>n!==meta.groups[key])) throw Error("Incomplete atlas");
}
const unique = values => [...new Set(values.filter(Boolean))].sort();
export function selection(rows, params) {
  const requested = params.get("sample");
  const sample = requested ? rows.find(r=>r[0]===requested) : null;
  const linkCell=params.get("cell");
  const firstInCell=linkCell && rows.find(r=>String(cellFor(r).index)===linkCell);
  const group = types.has(params.get("group")) ? params.get("group") :
    sample?.[4] || firstInCell?.[4] || "Ocean Surface";
  const subset = rows.filter(r=>r[4]===group);
  const areas = unique(subset.flatMap(r=>[r[11],r[14]]));
  const methods = unique(subset.map(r=>r[8]));
  const years = unique(subset.map(r=>r[1].slice(0,4))).reverse();
  const filters = new URLSearchParams({view:"plastics",group});
  const warnings = [];
  function read(key,choices) {
    const value = params.get(key);
    if(!value) return "";
    if(!choices.includes(value)) {
      warnings.push("The saved "+key+" is unavailable. Check the filters.");
      return "";
    }
    filters.set(key,value);
    return value;
  }
  const area=read("area",areas), method=read("method",methods), year=read("year",years);
  let cell;
  if(linkCell && /^\d{1,5}$/.test(linkCell) && +linkCell<64800) {
    cell=gridCell(89.5-Math.floor(+linkCell/360), +linkCell%360-179.5);
    filters.set("cell",String(cell.index));
  } else if(linkCell) warnings.push("Invalid cell. Showing worldwide coverage.");
  const matches = subset.filter(r=>(!area || [r[11],r[14]].includes(area)) &&
    (!method || r[8]===method) && (!year || r[1].startsWith(year)) &&
    (!cell || cell.index===cellFor(r).index));
  const index = matches.findIndex(r=>r[0]===requested);
  if(requested && index<0) warnings.push("Saved sample unavailable under these filters.");
  return {group,areas,methods,years,cell,matches,filters,index:Math.max(0,index),warnings};
}
export function extent(row, zoom) {
  if(!zoom) return {left:0, top:0, span:360};
  return {left:Math.max(0,Math.min(340,row[3]+170)), top:Math.max(0,Math.min(170,85-row[2])), span:20};
}
export function nearest(rows, x,y,width,height,view=extent(null,false)) {
  let smallest = 16**2, index = -1;
  rows.forEach((r,i)=>{
    const dx=(r[3]+180-view.left)*width/view.span, dy=(90-r[2]-view.top)*2*height/view.span;
    if(dx<0 || dx>width || dy<0 || dy>height) return;
    const d = (dx-x)**2+(dy-y)**2;
    if(d<smallest) { smallest=d; index=i; }
  });
  return index;
}

function quote(v) {
  let s=String(v??"");
  if(typeof v==="string" && /^\s*[=+@-]/.test(v)) s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}
export function csv(rows, studies, edition) {
  const heading = ["sample_id","sample_date","lat","lon","sample_type","value","unit","medium",
    "water_depth_m","sediment_depth_m","method","mesh_mm","ocean","region","subregion","country",
    "state","beach","collection_minutes","volunteers","accession","reference","doi","study_type",
    "organization","noaa_edition","woa_monthly_surface_1955_1964_c","woa_monthly_surface_2015_2022_c"];
  const records = rows.map(r=>{
    const [,unit,,medium]=types.get(r[4]);
    const [id,...study]=studies[r[10]];
    return [...r.slice(0,6),unit,medium,...r.slice(6,10),...r.slice(11,19),
      String(id).padStart(7,"0"),...study,edition,...r.slice(19).map(v=>v==null?"":v/1000)].map(quote).join(",");
  });
  return [heading.join(","), ...records].join("\r\n")+"\r\n";
}
