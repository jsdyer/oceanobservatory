import {PRODUCT, DATASET, VERSION, EXAMPLES} from "./world-config.mjs";

const BASE = "https://wmts.marine.copernicus.eu/teroWmts/";
export const layer = PRODUCT + "/" + DATASET + "_" + VERSION;
export const capabilities = BASE + layer + "?service=WMTS&request=GetCapabilities";
export const samples = 360 * 167;
export const fields = {
  TEMP: {
    title: "Temperature", units: "°C", sourceUnits: "degree_Celsius", min: -2, max: 32,
    palette: "plasma", colours: ["#0d0887","#4c02a1","#7e03a8","#aa2395","#cc4778","#e66c5c","#f89540","#fdc527","#f0f921"],
  },
  PSAL: {
    title: "Practical salinity", units: "PSS-78", sourceUnits: "PSS-78", min: 30, max: 38,
    palette: "viridis", colours: ["#440154","#472d7b","#3b528b","#2c728e","#21918c","#28ae80","#5ec962","#addc30","#fde725"],
  },
};

export function cell(latitude, longitude) {
  if (![latitude,longitude].every(Number.isFinite) || latitude < -77 || latitude > 89 || Math.abs(longitude) > 180) return null;
  const lat = Math.round(latitude), lon = Math.round(longitude) === 180 ? -180 : Math.round(longitude);
  return {lat, lon, index: (lat + 77) * 360 + lon + 180};
}

export function selection(params, months) {
  const lat = params.get("lat")?.trim(), lon = params.get("lon")?.trim();
  const point = (lat && lon && cell(Number(lat), Number(lon))) || cell(...EXAMPLES[0].slice(1));
  return {point, month: months.includes(params.get("month")) ? params.get("month") : months.at(-1),
    depth: params.get("depth") === "100" ? 100 : 1,
    quantity: params.get("quantity") === "PSAL" ? "PSAL" : "TEMP"};
}

export function monthsBefore(month, n) {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - n - 1)).toISOString().slice(0, 7);
}

export function displayPoint({lat, lon}) {
  return Math.abs(lat) + "° " + (lat > 0 ? "N" : lat < 0 ? "S" : "") + " · " +
    Math.abs(lon) + "° " + (lon > 0 ? "E" : lon < 0 ? "W" : "");
}

function request({quantity, month, depth}, operation, options) {
  return BASE + "?" + new URLSearchParams({
    service:"WMTS", request:operation, layer:layer + "/" + quantity,
    time:month + "-01T00:00:00Z", elevation:-depth, ...options,
  });
}

export function mapURL(state, half) {
  const f = fields[state.quantity];
  return request(state, "GetTile", {
    tilematrixset:"EPSG:4326@2x", tilematrix:0, tilerow:0, tilecol:half, format:"image/png",
    style:"cmap:" + f.palette + ",range:" + f.min + "/" + f.max,
  });
}

export function pointURL(state) {
  // EPSG:4326 zoom 5 has 64 × 32 tiles of 256 px. Resolve a single selected whole degree.
  const {lat, lon} = state.point;
  const x = Math.floor((lon + 180) * 8192 / 180);
  const y = Math.floor((90 - lat) * 8192 / 180);
  return request(state, "GetFeatureInfo", {
    tilematrixset:"EPSG:4326", tilematrix:5, tilerow:Math.floor(y/256), tilecol:Math.floor(x/256),
    i:x%256, j:y%256, infoformat:"application/json",
  });
}

export function parseValue(data, {point, quantity}) {
  const p = data?.features?.[0]?.properties;
  if (!p || p.datasetId !== layer || p.variableId !== quantity || p.units !== fields[quantity].sourceUnits ||
    !Number.isFinite(p.lat) || Math.abs(p.lat-point.lat) > 0.001 || !Number.isFinite(p.lon) ||
    Math.abs(p.lon-point.lon) > 0.001 || (p.value !== null && !Number.isFinite(p.value))) {
    throw new Error("Unexpected map response");
  }
  return p.value;
}

export function frame(raw, monthNumber, {quantity, depth}) {
  const offset = (monthNumber * 4 + (quantity === "PSAL" ? 2 : 0) + (depth === 100 ? 1 : 0)) * samples;
  if (monthNumber < 0 || offset + samples > raw.length) throw new Error("Missing grid");
  return raw.subarray(offset, offset + samples);
}

export function csv(rows, {quantity, depth, point}) {
  const header = "month,latitude,longitude,depth_m,variable,units,value,source,credit,doi";
  return [header, ...rows.map(([month, value]) => [month,point.lat,point.lon,depth,quantity,
    fields[quantity].sourceUnits,value == null ? "" : value.toFixed(2), DATASET,
    "Generated using E.U. Copernicus Marine Service Information","https://doi.org/10.48670/moi-00037"].join(","))].join("\r\n") + "\r\n";
}
