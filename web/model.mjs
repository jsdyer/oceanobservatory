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
