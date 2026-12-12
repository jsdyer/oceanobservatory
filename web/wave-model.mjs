import {HOURS, MARINE_API, MODEL} from "./wave-config.mjs";

const units = {wave_height: "m", wave_period: "s", wave_direction: "°"};

function validPoint({lat, lon}) {
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180;
}

export function forecastUrl(points, hours = HOURS) {
  if (points.length !== 2 || !points.every(validPoint)) throw new RangeError("Invalid coordinates");
  const pair = key => points.map(point => point[key]).join(",");
  return MARINE_API + "?" + new URLSearchParams({
    latitude: pair("lat"), longitude: pair("lon"), hourly: Object.keys(units).join(","),
    forecast_hours: hours, models: MODEL,
  }).toString().replaceAll("%2C", ",");
}

// Validate before replacing a working chart. Never align different times by array index.
export function compare(data) {
  const invalid = () => { throw new Error("Unexpected marine response"); };
  if (!Array.isArray(data) || data.length !== 2) invalid();
  const grids = data.map((site, i) => {
    const grid = {lat: site?.latitude, lon: site?.longitude};
    if (!validPoint(grid) || (site.location_id ?? 0) !== i || site.utc_offset_seconds !== 0 ||
        site.hourly_units?.time !== "iso8601" || !Array.isArray(site.hourly?.time) ||
        site.hourly.time.length < 2) invalid();
    for (const [key, unit] of Object.entries(units)) {
      const values = site.hourly[key];
      if (site.hourly_units[key] !== unit || !Array.isArray(values) || values.length !== site.hourly.time.length ||
          values.some(v => v !== null && (!Number.isFinite(v) || v < 0 || (key === "wave_direction" && v > 360)))) invalid();
    }
    return grid;
  });
  const [a, b] = data.map(d => d.hourly);
  if (a.time.length !== b.time.length) invalid();
  let biggest = -1, maxGap = -1;
  const rows = a.time.map((time, index) => {
    const stamp = Date.parse(time + "Z");
    if (time !== b.time[index] || !Number.isFinite(stamp) ||
        new Date(stamp).toISOString() !== time + ":00.000Z" || !time.endsWith(":00") ||
        (index && stamp - Date.parse(a.time[index - 1] + "Z") !== 3600000)) invalid();
    const readings = [a, b].map(site => ({
      height: site.wave_height[index], period: site.wave_period[index], direction: site.wave_direction[index],
    }));
    const [x, y] = readings.map(r => r.height);
    // Compare in hundredths of a metre to preserve ties at the published precision.
    const difference = x === null || y === null ? null : (Math.round(x * 100) - Math.round(y * 100)) / 100;
    if (difference !== null && Math.abs(difference) > maxGap) {
      biggest = index;
      maxGap = Math.abs(difference);
    }
    return {time, readings, difference};
  });
  const sameGrid = grids[0].lat === grids[1].lat && grids[0].lon === grids[1].lon;
  return {rows, grids, sameGrid, biggest};
}

export function waveCSV({rows, grids, points, retrieved}) {
  const header = "forecast_utc,point,requested_lat,requested_lon,grid_lat,grid_lon,wave_height_m,wave_period_s,wave_from_deg,retrieved_utc,model,source,licence";
  const lines = rows.flatMap(({time, readings}) => readings.map(({height, period, direction}, i) => [
    time + "Z", "AB"[i], points[i].lat, points[i].lon, grids[i].lat, grids[i].lon, height,
    period, direction, retrieved, MODEL, "NOAA NCEP GFS Wave via " + MARINE_API, "https://creativecommons.org/licenses/by/4.0/",
  ].join(",")));
  return [header, ...lines].join("\r\n") + "\r\n";
}
