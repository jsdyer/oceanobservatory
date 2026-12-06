import { chartTime, comparison, csv, dayRows, extent, readings, spacing, chartPoints, nearest } from "./model.mjs?v=2";

const $ = id => document.getElementById(id);
const number = new Intl.NumberFormat("en-CA", { maximumFractionDigits: 4 });
const fmt = value => number.format(value);
const dataset = $("series"), metric = $("metric"), date = $("date"), compare = $("compare");
let series, current, selected;
const preset = new URL(location.href).searchParams;
const dates = item => [...new Set(item.rows.map(([when]) => when.slice(0,10)))];
const span = item => [...new Set([dates(item)[0], dates(item).at(-1)])].join(" to ");

function options(select, list, value) {
  select.replaceChildren(...list.map(([key, title]) => new Option(title, key)));
  if (list.some(([key]) => key === value)) select.value = value;
}

function comparisonView() {
  const rows = comparison(series, compare.value);
  const limit = Math.ceil(Math.max(...rows.map(row => row.stats.max), 1));
  $("scale").textContent = `Each bar spans the lowest to highest saved oxygen reading on a common scale from 0 to ${limit} mL/L. Select a site to inspect its readings.`;
  $("sites").replaceChildren(...rows.map(({item, stats}) => {
    const link = document.createElement("a");
    link.href = `?series=${item.id}&date=${compare.value}&compare=${compare.value}${connect.checked ? "" : "&line=0"}#inspect`;
    const label = document.createElement("span");
    label.textContent = item.name;
    const detail = document.createElement("small");
    detail.textContent = `${fmt(item.depth)} m deep · ${compare.value || span(item)}`;
    label.append(detail);
    const track = document.createElement("span");
    track.className = "track";
    const bar = document.createElement("span");
    bar.style.left = 100 * stats.min / limit + "%";
    bar.style.width = 100 * (stats.max - stats.min) / limit + "%";
    track.append(bar);
    const range = document.createElement("span");
    range.textContent = `${fmt(stats.min)}–${fmt(stats.max)} mL/L`;
    link.append(label, track, range);
    return link;
  }));
}

const connect = $("connect"), slider = $("reading");
connect.checked = preset.get("line") !== "0";
let cadence, points = [], index = 0, bounds, stats;

function share(update = true) {
  const query = new URLSearchParams({series:current.id,date:date.value,metric:metric.value,compare:compare.value});
  if (!connect.checked) query.set("line","0");
  if (points[index]) query.set("at",points[index].when);
  $("share").href = "?" + query + "#inspect";
  if (update) history.replaceState(null, "", "?" + query + location.hash);
}

function chart() {
  if (!current || !stats) return;
  const title = metric.selectedOptions[0].text;
  const canvas = $("plot");
  const w = canvas.clientWidth, h = canvas.clientHeight, ratio = window.devicePixelRatio || 1;
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  const [first,last] = bounds;
  const range = stats.max - stats.min;
  const x = time => 68 + (last === first ? .5 : (time-first)/(last-first)) * (w-80);
  const y = value => 15 + (range ? (stats.max-value)/range : .5) * (h-48);
  const style = getComputedStyle(canvas);
  const sea = style.getPropertyValue("--sea").trim();
  ctx.font = "12px system-ui";
  ctx.fillStyle = style.color;
  ctx.textAlign = "right";
  for (let i = 0; i <= 4; i++) {
    if (!range && i !== 2) continue;
    const value = stats.max - range * i / 4;
    ctx.fillText(fmt(value),61,y(value)+4);
    ctx.globalAlpha = 0.2;
    ctx.fillRect(68,y(value),w-80,1);
    ctx.globalAlpha = 1;
  }
  const sameDay = selected[0][0].slice(0,10) === selected.at(-1)[0].slice(0,10);
  const label = time => new Date(time).toISOString().slice(...(sameDay ? [11,16] : [0,10]));
  // Keep the end labels at the actual times. Space interior labels on whole
  // clock divisions, skipping any that would crowd their neighbours on phones.
  ctx.textAlign = "left";
  ctx.fillText(label(first),x(first),h-8);
  if (label(first) !== label(last)) {
    const day = 86400000;
    const intervals = sameDay ? [1,2,5,10,15,30,60,120,180,240,360,720].map(n => n*60000)
      : [1,2,3,5,7,10,14,30,60,90,180,365].map(n => n*day);
    const width = ctx.measureText(label(first)).width;
    const step = intervals.find(n => n*(w-80)/(last-first) >= width+50) || Infinity;
    ctx.textAlign = "right";
    ctx.fillText(label(last),x(last),h-8);
    ctx.textAlign = "center";
    for (let time = Number.isFinite(step) ? Math.ceil(first/step)*step : last; time < last; time += step) {
      if (Math.min(x(time)-x(first),x(last)-x(time)) < 1.5*width+8) continue;
      ctx.fillText(label(time),x(time),h-8);
    }
  }
  ctx.textAlign = "left";
  ctx.fillText("UTC",12,h-8);
  if (connect.checked) {
    ctx.beginPath();
    for (const p of points) {
      if (p.join) ctx.lineTo(x(p.time),y(p.value));
      else ctx.moveTo(x(p.time),y(p.value));
    }
    ctx.strokeStyle = sea;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "round";
    ctx.globalAlpha = .78;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = sea;
  const radius = points.length < 80 ? 3 : 2;
  for (const p of points) {
    ctx.beginPath();
    ctx.arc(x(p.time),y(p.value),radius,0,2*Math.PI);
    ctx.fill();
  }
  const p = points[index];
  ctx.beginPath();
  ctx.arc(x(p.time),y(p.value),5.5,0,2*Math.PI);
  ctx.fillStyle = "#ffb456";
  ctx.fill();
  ctx.strokeStyle = style.color;
  ctx.lineWidth = 2;
  ctx.stroke();
  const unit = title.match(/\(([^)]+)\)$/)?.[1] || title;
  const readout = `${fmt(p.value)} ${unit} · ${p.when.replace("T"," ").replace(/Z$/," UTC")}`;
  $("value").textContent = readout;
  slider.value = index;
  slider.setAttribute("aria-valuetext",readout);
}

function describe() {
  const gaps = points.slice(1).filter(p => !p.join);
  const after = points.indexOf(gaps[0]);
  const clock = p => p.when.slice(0,19).replace("T"," ");
  const gap = after > 0 ? ` ${gaps.length === 1 ? "The break" : "The first of "+gaps.length+" breaks"} runs from ${clock(points[after-1])} to ${clock(points[after])} UTC.` : "";
  const interval = cadence.minutes ? ` The usual spacing here is about ${fmt(Math.round(cadence.minutes*10)/10)} minutes.` : "";
  $("range").textContent = !stats ? "" : points.length === 1 ? "Only one reading is available." :
    "Each dot is a saved reading." + interval + (connect.checked ?
      " Lines guide the eye between readings. They stop at missing values and unusually long intervals." + gap : "");
}

function selectPoint(next, update = true) {
  if (!points[next]) return;
  index = next;
  chart();
  share(update);
}

slider.addEventListener("input", () => selectPoint(slider.valueAsNumber,false));
slider.addEventListener("change", () => share());
for (const [id,key] of [["low","min"],["high","max"]]) {
  $(id).addEventListener("click", () => selectPoint(points.findIndex(p => p.value === stats[key])));
}
$("plot").addEventListener("click", event => {
  const [first,last] = bounds;
  const fraction = (event.offsetX-68)/($("plot").clientWidth-80);
  selectPoint(nearest(points,first + fraction*(last-first)));
});
connect.addEventListener("change", () => { chart(); describe(); share(); comparisonView(); });

function show(update = true, when = points[index]?.when) {
  selected = dayRows(current,date.value);
  const column = metric.value === "0" ? 0 : 1;
  const rows = readings(selected,metric.value);
  stats = extent(rows,column);
  bounds = [chartTime(rows[0][0]),chartTime(rows.at(-1)[0])];
  points = chartPoints(rows,column,cadence);
  index = when && Number.isFinite(chartTime(when)) ? nearest(points,chartTime(when)) : 0;
  slider.max = Math.max(0,points.length-1);
  slider.disabled = points.length < 2;
  $("plot").hidden = $("inspect-point").hidden = !stats;
  connect.disabled = points.length < 2;
  const title = metric.selectedOptions[0].text;
  const days = [...new Set([rows[0][0].slice(0,10),rows.at(-1)[0].slice(0,10)])].join(" to ");
  $("caption").textContent = stats
    ? `${current.name} · ${days} UTC · ${title}`
    : "No reported measurements in the selected window.";
  $("summary-text").textContent = stats ? `${fmt(stats.count)} of ${fmt(rows.length)} rows have readings, ranging from ${fmt(stats.min)} to ${fmt(stats.max)}.` : "";
  $("plot").setAttribute("aria-label",$("caption").textContent+" "+$("summary-text").textContent);
  describe();
  chart();
  const table = $("table");
  table.replaceChildren();
  const header = table.createTHead().insertRow();
  const celsius = readings(selected, "celsius");
  const columns = ["Observation (UTC)", ...current.columns];
  if (current.columns.length > 1) columns.push("Derived temperature (°C)");
  for (const title of columns) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = title;
    header.append(cell);
  }
  const body = table.createTBody();
  for (let i = selected.length - 1; i >= 0; i--) {
    const [when, values] = selected[i];
    const row = body.insertRow();
    row.insertCell().textContent = when;
    for (const value of values.length === 1 ? values : [...values, celsius[i][1]]) {
      row.insertCell().textContent = Number.isFinite(value) ? fmt(value) : "Unreported";
    }
  }
  $("export").disabled = false;
  share(update);
}

function changeSeries(day = "", preferred = metric.value, update = true) {
  current = series.find(item => item.id === dataset.value);
  cadence = spacing(current);
  const metrics = [["0", current.columns[0]]];
  const hasTemp = extent(current.rows, 1);
  if (hasTemp) metrics.push(["celsius", "Water temperature (°C)"], ["1", current.columns[1]]);
  options(metric, metrics, preferred);
  options(date, [["", "All saved dates"], ...dates(current).reverse().map(day => [day, day])], day);
  $("context").textContent = `${current.name} · ${fmt(current.depth)} m deep · ${current.instrument} · ${current.latitude}°, ${current.longitude}° (latitude, longitude).`;
  $("method").textContent = (current.minutes
    ? `Saved the first row in each occupied ${current.minutes}-minute UTC interval (${fmt(current.rows.length)} of ${fmt(current.sourceRows)} source rows). Brief peaks can be missed.`
    : `Saved all ${fmt(current.sourceRows)} rows returned by ONC. Dates without readings are omitted.`)
    + (hasTemp ? " Celsius equals kelvin minus 273.15." : " This sample has no reported temperature.");
  $("source").href = current.source;
  $("raw").href = current.raw;
  $("raw").textContent = `Original ONC CSV (${fmt(current.sourceRows)} rows at capture)`;
  $("doi").href = "https://doi.org/" + current.doi;
  show(update, update ? "" : preset.get("at"));
}

for (const node of [date, metric]) node.addEventListener("change", () => show());
compare.addEventListener("change", () => { comparisonView(); show(); });
dataset.addEventListener("change", () => changeSeries());
window.addEventListener("resize", chart);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", chart);
$("export").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([csv(selected, current.columns)], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${current.id}-observations.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
try {
  const result = await fetch(new URL("data/series.json", import.meta.url));
  if (!result.ok) throw new Error("The saved observations could not be loaded.");
  const data = await result.json();
  series = data.series;
  const days = [...new Set(series.flatMap(dates))].sort().reverse();
  const shared = days.filter(day => comparison(series, day).length > 1);
  options(compare, [["", "All historical windows"], ...shared.map(day => [day, day + " UTC"])],
    preset.get("compare") ?? "");
  options(dataset, series.map(item => [item.id, `${item.name} · ${item.depth} m · ${span(item)}`]), preset.get("series"));
  $("retrieved").textContent = `${series.length} historical deployments · Ocean Networks Canada data retrieved ${data.captured.slice(0, 10)} UTC.`;
  comparisonView();
  changeSeries(preset.get("date"), preset.get("metric"), false);
  if (location.hash === "#inspect" || (!location.hash && preset.has("series"))) $("inspect").scrollIntoView();
} catch (error) {
  $("retrieved").textContent = error.message;
}
