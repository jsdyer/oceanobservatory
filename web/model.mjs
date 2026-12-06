export function dayRows(series, date) {
  return !date ? series.rows : series.rows.filter(([when]) => when.startsWith(date));
}

export function extent(rows, column) {
  const values = rows.map(([, values]) => values[column]).filter(Number.isFinite);
  if (!values.length) return null;
  return { min: Math.min(...values), max: Math.max(...values), count: values.length };
}

export function chartTime(label) {
  const hourEnding = /^(\d{4}-\d{2}-\d{2}) HE (\d{2})$/.exec(label);
  if (hourEnding) return Date.parse(hourEnding[1] + "T00:00:00Z") + Number(hourEnding[2]) * 3600000;
  // Operator local labels are plotted on their stated clock axis.
  return Date.parse(/[Zz]|[+-]\d{2}:\d{2}$/.test(label) ? label : label + "Z");
}

export function csv(rows, columns) {
  const cell = value => '"' + String(value ?? "").replaceAll('"', '""') + '"';
  return [["Observation", ...columns], ...rows.map(([when, values]) => [when, ...values])]
    .map(row => row.map(cell).join(",")).join("\r\n");
}

// Celsius is derived from the archived Kelvin column. The original stays in the CSV.
export function readings(rows, metric) {
  if (metric !== "celsius") return rows;
  return rows.map(([when, values]) => [when, [values[0],
    Number.isFinite(values[1]) ? Number((values[1] - 273.15).toFixed(4)) : null]]);
}

export function comparison(series, day) {
  return series.map(item => ({ item, stats: extent(dayRows(item, day), 0) }))
    .filter(entry => entry.stats).sort((a,b) => a.item.depth - b.item.depth);
}

// Estimate spacing from the whole deployment so narrowing to one day never
// turns an outage into a line. For thinned exports compare occupied UTC bins:
// two adjacent five-minute bins can hold readings almost ten minutes apart.
export function spacing(item) {
  const size = item.minutes * 60000;
  const slot = time => size ? Math.floor(time / size) : time;
  const times = item.rows.map(([when]) => slot(chartTime(when)));
  const steps = times.slice(1).map((time,i) => time - times[i]).filter(n => n > 0).sort((a,b) => a-b);
  // Lower median resists a single large break in short windows.
  const usual = steps[Math.floor((steps.length-1)/2)] || 0;
  return {minutes: usual * (size || 1) / 60000,
    adjacent: (a,b) => b > a && slot(b)-slot(a) <= 1.5 * usual};
}

export function chartPoints(rows, column, cadence) {
  const points = [];
  let previous = null;
  for (const [when, values] of rows) {
    const value = values[column];
    if (!Number.isFinite(value)) { previous = null; continue; }
    const time = chartTime(when);
    points.push({when, time, value, join: previous !== null && cadence.adjacent(previous,time)});
    previous = time;
  }
  return points;
}

export function nearest(points, time) {
  return points.reduce((best,p,i) => best < 0 || Math.abs(p.time-time) < Math.abs(points[best].time-time) ? i : best,-1);
}
