// NOAA one-degree cell centres, rows north to south in our binary files.
export const size = 360 * 180;
export const periods = ["1955–1964", "1965–1974", "1975–1984", "1985–1994",
  "1995–2004", "2005–2014", "2015–2022"];
export const months = ["Annual", "January", "February", "March", "April", "May",
  "June", "July", "August", "September", "October", "November", "December"];
export const depths = [0, 100, 500];
export const places = [
  ["Off Nova Scotia", 42.5, -63.5], ["West of Tofino", 49.5, -128.5],
  ["Labrador Sea", 57.5, -53.5], ["Beaufort Sea", 74.5, -137.5],
  ["South of Iceland", 61.5, -20.5], ["East of Japan", 36.5, 148.5],
  ["Great Australian Bight", -37.5, 130.5], ["Equatorial Pacific", 0.5, -130.5],
];

export function gridCell(lat, lon) {
  if (![lat,lon].every(Number.isFinite) || Math.abs(lat)>90 || Math.abs(lon)>180) return null;
  const x = lon === 180 ? 0 : Math.floor(lon+180);
  const y = Math.min(179, Math.floor(90-lat));
  return {lat:89.5-y, lon:x-179.5, x, y, index:360*y+x};
}
export function readState(p) {
  const read = key => p.get(key)?.trim() ? Number(p.get(key)) : NaN;
  const value = (key, options, fallback) => options.includes(read(key)) ? read(key) : fallback;
  const point = gridCell(read("lat"), read("lon")) || gridCell(...places[0].slice(1));
  const start = value("start", periods.slice(1).map((_,i)=>i), 0);
  const end = value("end", periods.map((_,i)=>i).filter(i=>i>start), periods.length-1);
  return {point, start, end, depth:value("depth",depths,0), month:value("month",months.map((_,i)=>i),0),
    field:p.get("field")==="salt" ? 1 : 0};
}
export function stateURL({point, start, end, depth, month, field}) {
  return "?" + new URLSearchParams({view:"memory", lat:point.lat, lon:point.lon, month, depth,
    field:field?"salt":"temp", start, end});
}
export function reading(data, cell, period, field) {
  const v = data[(period*2+field)*size+cell];
  return v === 65535 ? null : v-5000; // integer thousandths
}
export function difference(from, to) {
  return from === null || to === null ? null : to-from;
}
export function series(data, cell, field) {
  return periods.map((_,period)=>reading(data,cell,period,field));
}
export function format(value, signed=false) {
  return value === null ? "—" : (signed && value>0 ? "+" : "") + (value/1000).toFixed(3);
}
export function coordinate(pt) {
  return Math.abs(pt.lat)+"° "+(pt.lat<0?"S":"N")+", "+Math.abs(pt.lon)+"° "+(pt.lon<0?"W":"E");
}
export function csv(data, state, sources) {
  const {point, start, month, depth} = state;
  const out = [["Product","Cell latitude","Cell longitude","Depth (m)","Mean","Period","Baseline",
    "Temperature (C)","Practical salinity (PSS-78)","Temperature difference (C)",
    "Salinity difference","NOAA temperature file","NOAA salinity file"]];
  const t = series(data, point.index, 0), s = series(data, point.index, 1);
  const number = n => n === null ? "" : format(n);
  periods.forEach((period,i) => out.push(["WOA23",point.lat,point.lon,depth,months[month],period,periods[start],
    number(t[i]),number(s[i]),number(difference(t[start],t[i])),number(difference(s[start],s[i])),
    sources[2*i].url,sources[2*i+1].url]));
  return out.map(row=>row.join(",")).join("\r\n")+"\r\n";
}
