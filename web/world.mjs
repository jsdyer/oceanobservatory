import {EXAMPLES} from "./world-config.mjs";
import {cell, selection, fields, monthsBefore, displayPoint, csv} from "./ocean-model.mjs";
import {archived, published} from "./ocean-source.mjs";

const $ = id => document.getElementById(id);
const date = month => new Date(month + "-01T00:00Z").toLocaleString("en-CA", {timeZone:"UTC", month:"short", year:"numeric"});
const message = (id, value) => { $(id).textContent = value; };
const params = new URL(location.href).searchParams;
const hasArchive = $("world").hasAttribute("data-archive");
let useArchive = hasArchive && params.get("source") === "archive";
let source, state, rows = [], revision = 0;
const unit = () => fields[state.quantity].units;

function drawHistory() {
  if ($("monthly").hidden || $("world").hidden || !rows.length) return;
  const canvas = $("monthly-plot"), width = canvas.clientWidth, height = canvas.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  const style = getComputedStyle(canvas);
  const actual = rows.map(r => r[1]).filter(Number.isFinite);
  const low = Math.min(...actual), high = Math.max(...actual);
  const pad = Math.max((high-low)*.1,.05);
  const x = i => 54 + (width-73)*i/(rows.length-1);
  const y = v => 15 + (height-50)*(high+pad-v)/(high-low+2*pad);
  ctx.fillStyle = style.color;
  ctx.font = "12px system-ui";
  ctx.strokeStyle = style.getPropertyValue("--line");
  for (let i=0; i<=4; i++) {
    const v = low-pad + (high-low+2*pad)*i/4;
    ctx.fillText(v.toFixed(2), 4, y(v)+4);
    ctx.beginPath();
    ctx.moveTo(50,y(v)); ctx.lineTo(width-8,y(v)); ctx.stroke();
  }
  const step = width > 550 ? 2 : 4;
  rows.forEach(([month],i) => {
    if ((i % step === 0 && x(i) < width-84) || i === rows.length-1) {
      ctx.textAlign = i === rows.length-1 ? "right" : "center";
      ctx.fillText(date(month), i === rows.length-1 ? width-5 : x(i), height-10);
    }
  });
  ctx.strokeStyle = ctx.fillStyle = style.getPropertyValue("--sea");
  ctx.lineWidth = 2;
  rows.forEach(([,v],i) => {
    if (!Number.isFinite(v)) return;
    if (i && Number.isFinite(rows[i-1][1])) {
      ctx.beginPath();
      ctx.moveTo(x(i-1),y(rows[i-1][1])); ctx.lineTo(x(i),y(v)); ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x(i),y(v),3,0,Math.PI*2); ctx.fill();
  });
}

async function plotYear() {
  const atStart = revision;
  const months = Array.from({length:12}, (_,i) => monthsBefore(state.month, 11-i));
  const next = months.map(month => [month,null]);
  $("history-button").disabled = true;
  message("series-status", "Loading monthly estimates…");
  const indexes = months.map((m,i) => i).filter(i => source.months.includes(months[i]));
  // At most two point requests in flight. A new selection abandons the remaining work.
  try {
    for (let i=0; i<indexes.length; i+=2) {
      if (revision !== atStart) return;
      await Promise.all(indexes.slice(i,i+2).map(async index => {
        next[index][1] = await source.value({...state, month:months[index]});
      }));
    }
    if (revision !== atStart) return;
    const data = next.filter(r => Number.isFinite(r[1]));
    if (!data.length) throw new Error("No values");
    rows = next;
    const values = data.map(r => r[1]);
    message("series-status", "");
    message("monthly-title", fields[state.quantity].title + " (" + unit() + ") · " + displayPoint(state.point) + " · " + state.depth + " m");
    message("monthly-summary", data.length + " of 12 months available. Range " + Math.min(...values).toFixed(2) + " to " + Math.max(...values).toFixed(2) + " " + unit() + ". Gaps have no estimate.");
    message("monthly-units", fields[state.quantity].title + " (" + unit() + ")");
    $("monthly-rows").replaceChildren(...rows.map(([month,v]) => {
      const tr = document.createElement("tr");
      tr.insertCell().textContent = date(month);
      tr.insertCell().textContent = Number.isFinite(v) ? v.toFixed(2) : "Unavailable";
      return tr;
    }));
    $("monthly").hidden = false;
    drawHistory();
  } catch {
    if (revision !== atStart) return;
    message("series-status","The series could not be loaded. Try plotting again.");
    $("history-button").disabled = false;
  }
}

let mapVersion = 0;
async function drawMap() {
  const request = ++mapVersion;
  const ctx = $("tiles").getContext("2d");
  ctx.clearRect(0,0,1024,512);
  $("map-error").hidden = false;
  message("map-error","Loading the map…");
  try {
    const paint = await source.map(state);
    if (request !== mapVersion) return;
    paint(ctx);
    $("map-error").hidden = true;
  } catch {
    if (request === mapVersion) message("map-error","Map unavailable. Try entering coordinates or choose a different month.");
  }
}

async function render(updateMap=true) {
  const id = ++revision;
  const {quantity, month, depth, point} = state;
  const {lat,lon} = point;
  const f = fields[quantity];
  $("latitude").value = lat;
  $("longitude").value = lon;
  $("marker").hidden = false;
  $("marker").style.left = ((180+lon)/3.6) + "%";
  $("marker").style.top = ((90-lat)/1.8) + "%";
  message("world-title", f.title + " at " + depth + " m · " + date(month));
  message("scale-low","≤ " + f.min + " " + f.units);
  message("scale-high","≥ " + f.max + " " + f.units);
  $("colour").style.background = "linear-gradient(90deg," + f.colours.join(",") + ")";
  message("location", displayPoint(point) + " · " + depth + " m · " + date(month));
  message("current-value", "Checking point…");
  message("change", "");
  message("series-status","");
  $("monthly").hidden = true;
  $("history-button").disabled = true;
  rows = [];
  const base = "?" + new URLSearchParams({view:"world", lat, lon, month, depth, quantity});
  const url = base + (useArchive ? "&source=archive" : "");
  if (hasArchive) {
    $("data-mode").hidden = false;
    $("data-mode").href = base + (useArchive ? "" : "&source=archive");
    message("data-mode", useArchive ? "Use Copernicus Marine online" : "Use the saved archive for local point lookups");
  }
  $("world-share").href = url;
  if (!$("world").hidden) history.replaceState(null, "", url);
  if (updateMap) drawMap();
  try {
    const now = await source.value(state);
    if (revision !== id) return;
    if (now === null) {
      message("current-value","No estimate here");
      message("change","Try a coloured area offshore or switch to 1 m.");
      return;
    }
    message("current-value", now.toFixed(2) + " " + f.units);
    const past = monthsBefore(month, 12);
    $("history-button").disabled = false;
    if (!source.months.includes(past)) {
      message("change","The same month last year is outside this collection.");
      return;
    }
    const then = await source.value({...state, month:past}).catch(() => null);
    if (revision !== id) return;
    if (then === null) message("change","Comparison unavailable for " + date(past) + ".");
    else {
      const delta = Number(now.toFixed(2)) - Number(then.toFixed(2));
      const change = Math.abs(delta) < .005 ? "Unchanged" : Math.abs(delta).toFixed(2) + " " + f.units + (delta > 0 ? " higher" : " lower");
      message("change", change + " compared with " + date(past) + " (" + then.toFixed(2) + " " + f.units + ").");
    }
  } catch {
    if (revision !== id) return;
    message("current-value","Estimate unavailable");
    message("change","Press Inspect point to try again.");
  }
}

function inspect(lat,lon) {
  const point = cell(lat,lon);
  if (point) {
    state = {...state, point};
    render(!$("map-error").hidden);
  }
}

try {
  if (useArchive) source = await archived();
  else {
    try { source = await published(); }
    catch (error) {
      if (!hasArchive) throw error;
      useArchive = true;
      source = await archived();
    }
  }
  state = selection(params, source.months);
  message("ocean-status", date(source.months[0]) + " – " + date(source.months.at(-1)) + " · " + source.note);
  for (const month of [...source.months].reverse()) $("month").add(new Option(date(month), month));
  for (const key of ["quantity", "month", "depth"]) {
    $(key).value = state[key];
    $(key).addEventListener("change", () => {
      state = {...state, [key]: key === "depth" ? Number($(key).value) : $(key).value};
      render();
    });
  }
  for (const [name,lat,lon] of EXAMPLES) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = name;
    button.addEventListener("click", () => inspect(lat,lon));
    $("world-examples").append(button);
  }
  $("tiles").addEventListener("click", event => {
    const rect = $("tiles").getBoundingClientRect();
    const lat = 90 - 180*(event.clientY-rect.top)/rect.height;
    if (lat < -77 || lat > 89) {
      message("series-status","Choose a point between 77° S and 89° N.");
      return;
    }
    inspect(lat,360*(event.clientX-rect.left)/rect.width-180);
  });
  $("choose-point").addEventListener("submit", event => {
    event.preventDefault();
    inspect($("latitude").valueAsNumber, $("longitude").valueAsNumber);
  });
  $("history-button").addEventListener("click", plotYear);
  $("monthly-csv").addEventListener("click", () => {
    const link = document.createElement("a");
    link.download = "ocean-" + state.quantity + "-" + state.point.lat + "-" + state.point.lon + "-" + state.month + ".csv";
    link.href = URL.createObjectURL(new Blob([csv(rows,state)], {type:"text/csv"}));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  window.addEventListener("resize",drawHistory);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change",drawHistory);
  $("world-main").hidden = false;
  render();
} catch {
  message("ocean-status","Copernicus Marine months could not be loaded. Reload to try again or explore Canadian sensors.");
}
