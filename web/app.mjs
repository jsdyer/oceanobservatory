import { chartTime, comparison, csv, dayRows, extent, readings } from "./model.mjs";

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
    link.href = `?series=${item.id}&date=${compare.value}&compare=${compare.value}#inspect`;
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

function chart() {
  if (!current) return;
  const column = metric.value === "0" ? 0 : 1;
  const rows = readings(selected, metric.value);
  const stats = extent(rows, column);
  const title = metric.selectedOptions[0].text;
  const canvas = $("plot");
  canvas.hidden = !stats;
  $("caption").textContent = stats
    ? `${title} · ${fmt(stats.count)} of ${fmt(rows.length)} saved rows · ${fmt(stats.min)} to ${fmt(stats.max)}`
    : "No reported measurements in the selected window.";
  canvas.setAttribute("aria-label", $("caption").textContent);
  if (!stats) return;
  const w = canvas.clientWidth, h = canvas.clientHeight, ratio = window.devicePixelRatio || 1;
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  const first = chartTime(rows[0][0]), last = chartTime(rows.at(-1)[0]);
  const range = stats.max - stats.min;
  ctx.font = "12px system-ui";
  ctx.fillStyle = getComputedStyle(canvas).color;
  ctx.textAlign = "right";
  for (let i = 0; i <= 4; i++) {
    const y = 15 + i * (h - 48) / 4;
    if (!range && i !== 2) continue;
    ctx.fillText(fmt(stats.max - range * i / 4), 61, y + 4);
    ctx.globalAlpha = 0.2;
    ctx.fillRect(68, y, w - 80, 1);
    ctx.globalAlpha = 1;
  }
  const label = when => first === last || rows[0][0].slice(0,10) === rows.at(-1)[0].slice(0,10)
    ? when.slice(11,19) : when.slice(0,10);
  if (last !== first) ctx.fillText(label(rows.at(-1)[0]), w - 6, h - 8);
  ctx.textAlign = "left";
  ctx.fillText(label(rows[0][0]), 60, h - 8);
  ctx.fillStyle = getComputedStyle(canvas).getPropertyValue("--sea").trim();
  for (const [when, values] of rows) {
    if (!Number.isFinite(values[column])) continue;
    const x = 68 + (last === first ? .5 : (chartTime(when) - first) / (last - first)) * (w - 80);
    const y = 15 + (range ? (stats.max - values[column]) / range : .5) * (h - 48);
    ctx.beginPath();
    ctx.arc(x, y, 2.1, 0, 2 * Math.PI);
    ctx.fill();
  }
}

function show(update = true) {
  selected = dayRows(current, date.value);
  $("range").textContent = `UTC · ${selected[0][0]} to ${selected.at(-1)[0]}. Each dot is one saved reading. Gaps are left open.`;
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
  const query = new URLSearchParams({series: current.id, date: date.value, metric: metric.value, compare: compare.value});
  $("share").href = "?" + query + "#inspect";
  if (update) history.replaceState(null, "", "?" + query + location.hash);
}

function changeSeries(day = "", preferred = metric.value, update = true) {
  current = series.find(item => item.id === dataset.value);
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
  show(update);
}

for (const node of [date, metric]) node.addEventListener("change", show);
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
