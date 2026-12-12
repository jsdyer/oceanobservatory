import {HOURS, PLACES, TIMEOUT_MS} from "./wave-config.mjs";
import {compare, forecastUrl, waveCSV} from "./wave-model.mjs";

const $ = id => document.getElementById(id);
const keys = ["a", "b"];
const slider = $("wave-hour");
const canvas = $("wave-chart");
const sample = "./data/wave-example.json";
const stamp = time => time.slice(0,16).replace("T", " ");
const coords = point => point.lat + "°, " + point.lon + "°";
const height = value => value === null ? "—" : value.toFixed(2);
const preset = point => PLACES.find(p => p.lat === point.lat && p.lon === point.lon);
let result;

function status(message, error = false) {
  $("wave-status").toggleAttribute("data-error", error);
  $("wave-status").textContent = message;
}

function selectPoint(key) {
  const place = PLACES[$("wave-" + key).value];
  $("custom-" + key).hidden = !!place;
  for (const coord of ["lat", "lon"]) {
    const input = $(coord + "-" + key);
    if (place) input.value = place[coord];
    input.disabled = !!place;
  }
  $("wave-hint").hidden = keys.every(k => $("custom-" + k).hidden);
}

function setup(key, i) {
  const menu = $("wave-" + key);
  for (const [index, point] of PLACES.entries()) menu.add(new Option(point.name, index));
  menu.add(new Option("Coordinates…", "custom"));
  menu.value = PLACES[i] ? String(i) : "custom";
  menu.addEventListener("change", () => selectPoint(key));
  selectPoint(key);
}

function draw() {
  if (!result || !canvas.clientWidth) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  ctx.scale(ratio, ratio);
  const {rows} = result;
  const max = Math.max(1, Math.ceil(Math.max(...rows.flatMap(row => row.readings.map(r => r.height ?? 0)))));
  const x = index => 37 + (w - 48) * index / (rows.length - 1);
  const y = value => 13 + (h - 43) * (1 - value / max);
  ctx.font = "12px system-ui";
  ctx.fillStyle = "#d2e6ed";
  ctx.textAlign = "right";
  for (let i = 0; i <= 4; i++) {
    const level = max * i / 4;
    ctx.fillText(String(level), 31, y(level) + 4);
    ctx.strokeStyle = "#416177";
    ctx.beginPath();
    ctx.moveTo(37, y(level));
    ctx.lineTo(w - 10, y(level));
    ctx.stroke();
  }
  const labels = w > 550 ? 5 : 2;
  for (let i = 0; i < labels; i++) {
    const index = Math.round((rows.length - 1) * i / (labels - 1));
    ctx.textAlign = i === 0 ? "left" : i === labels - 1 ? "right" : "center";
    ctx.fillText(stamp(rows[index].time).slice(5), x(index), h - 7);
  }
  const selected = slider.valueAsNumber;
  ctx.fillRect(x(selected) - .5, 7, 1, h - 32);
  for (const [k, colour] of ["#68efce", "#ffc080"].entries()) {
    ctx.strokeStyle = ctx.fillStyle = colour;
    ctx.lineWidth = 2.7;
    ctx.setLineDash(k ? [8, 5] : []);
    ctx.beginPath();
    let gap = true;
    const dots = [];
    for (const [i, row] of rows.entries()) {
      const value = row.readings[k].height;
      if (value === null) { gap = true; continue; }
      if (gap) ctx.moveTo(x(i), y(value));
      else ctx.lineTo(x(i), y(value));
      if (i === selected || (gap && rows[i + 1]?.readings[k].height == null)) dots.push([i, value]);
      gap = false;
    }
    ctx.stroke();
    for (const [i, value] of dots) {
      ctx.beginPath();
      ctx.arc(x(i), y(value), k ? 4 : 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function inspect(index) {
  const {time, readings, difference} = result.rows[index];
  slider.value = index;
  slider.setAttribute("aria-valuetext", stamp(time) + " UTC");
  readings.forEach(({height: h, period, direction}, i) => {
    const key = keys[i];
    $("height-" + key).textContent = h === null ? "No height" : height(h) + " m";
    $("period-" + key).textContent = [
      period === null ? "No period" : period.toFixed(2) + " s",
      direction === null ? "Direction missing" : "from " + direction + "°",
    ].join(" · ");
  });
  const message = difference === null ? "No paired height" : difference === 0 ? "Same height"
    : (difference > 0 ? "A" : "B") + " is " + height(Math.abs(difference)) + " m higher";
  $("wave-selected").textContent = stamp(time) + " UTC · " + message;
  const row = $("wave-body").rows[index];
  $("wave-body").querySelector("[aria-current]")?.removeAttribute("aria-current");
  row.setAttribute("aria-current", "true");
  $("wave-row-link").href = "#" + row.id;
  draw();
}

function display(forecasts, points, retrieved, saved) {
  const data = compare(forecasts);
  const {rows, grids, sameGrid, biggest} = data;
  if (!saved && rows.length !== HOURS) throw new Error("Incomplete response");
  result = {...data, points, retrieved, saved};
  $("wave-result").hidden = false;
  $("wave-details").open = false;
  $("wave-original").href = saved ? sample : forecastUrl(points);
  $("wave-original").textContent = saved ? "Saved forecast JSON" : "Latest Open-Meteo JSON (updates)";
  if ($("wave-json").href) URL.revokeObjectURL($("wave-json").href);
  $("wave-json").hidden = saved;
  if (!saved) {
    const record = JSON.stringify({retrieved, source: $("wave-original").href, points, forecasts});
    $("wave-json").href = URL.createObjectURL(new Blob([record], {type:"application/json"}));
    $("wave-json").download = "gfs-waves-" + rows[0].time.slice(0,10) + ".json";
  }
  const names = points.map((p, i) => "AB"[i] + " · " + (preset(p)?.name ?? coords(p)));
  keys.forEach((key, i) => { $("wave-name-" + key).textContent = names[i]; });
  $("wave-range").textContent = stamp(rows[0].time) + " to " + stamp(rows.at(-1).time) + " UTC";
  const coverage = grids.map((grid, i) => {
    const count = rows.filter(row => row.readings[i].height !== null).length;
    const requested = coords(points[i]);
    const location = requested === coords(grid) ? "grid " + requested : requested + " → grid " + coords(grid);
    return "AB"[i] + " · " + location + " · " + count + "/" + rows.length + " heights.";
  });
  $("wave-grid").textContent = coverage.join("\n");
  $("wave-body").replaceChildren();
  for (const [index, {time, readings, difference}] of rows.entries()) {
    const tr = $("wave-body").insertRow();
    tr.id = "wave-hour-" + index;
    tr.tabIndex = -1;
    for (const text of [stamp(time), ...readings.map(r => height(r.height)), height(difference)]) {
      tr.insertCell().textContent = text;
    }
  }
  slider.max = rows.length - 1;
  $("wave-gap").disabled = biggest === -1 || sameGrid;
  inspect(0);
  const notice = sameGrid ? " Both points use the same grid cell. Choose points farther apart."
    : biggest === -1 ? " No paired heights here. Try points farther offshore." : "";
  status((saved ? "Saved example" : "Forecast") + " · retrieved " + stamp(retrieved) + " UTC." + notice);
}

$("wave-form").addEventListener("submit", async event => {
  event.preventDefault();
  const points = keys.map(key => ({lat: $("lat-" + key).valueAsNumber, lon: $("lon-" + key).valueAsNumber}));
  $("wave-fields").disabled = true;
  status("Checking the latest forecast. Any chart below still shows the previous result.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(forecastUrl(points), {
      signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
    });
    if (response.status === 429) throw new Error("limited");
    if (!response.ok) throw new Error();
    display(await response.json(), points, new Date().toISOString(), false);
  } catch (error) {
    const reason = error.message === "limited" ? "Open-Meteo’s request limit was reached." : "Couldn’t load a verified forecast.";
    const prior = result ? " Still showing the " + (result.saved ? "saved example" : "previous result") + " from " + stamp(result.retrieved) + " UTC." : "";
    status(reason + " Try again later." + prior, true);
  } finally {
    clearTimeout(timer);
    $("wave-fields").disabled = false;
  }
});

$("wave-gap").addEventListener("click", () => inspect(result.biggest));
slider.addEventListener("input", () => inspect(slider.valueAsNumber));
canvas.addEventListener("click", event => {
  const position = (event.offsetX - 37) / (canvas.clientWidth - 48);
  inspect(Math.round(Math.min(1, Math.max(0, position)) * (result.rows.length - 1)));
});
window.addEventListener("resize", draw);
$("wave-row-link").addEventListener("click", event => {
  event.preventDefault();
  $("wave-details").open = true;
  const row = $("wave-body").rows[slider.valueAsNumber];
  row.focus();
  row.scrollIntoView({block: "center"});
});
$("wave-download").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([waveCSV(result)], {type:"text/csv;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "gfs-waves-" + result.rows[0].time.slice(0,10) + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
});

keys.forEach(setup);
$("wave-load").textContent = "Compare latest forecast · " + HOURS + " h";
try {
  const response = await fetch(sample);
  if (!response.ok) throw new Error();
  const {forecasts, points, retrieved} = await response.json();
  display(forecasts, points, retrieved, true);
} catch {
  status("The saved example is unavailable. Try comparing the latest forecast.", true);
} finally {
  $("wave-fields").disabled = false;
}
