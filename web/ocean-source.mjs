import {capabilities, layer, fields, mapURL, pointURL, parseValue, frame, samples} from "./ocean-model.mjs";
import {DATASET} from "./world-config.mjs";

async function get(url) {
  const response = await fetch(url, {referrerPolicy:"no-referrer", credentials:"omit", signal:AbortSignal.timeout(22000)});
  if (!response.ok) throw new Error("Unavailable");
  return response;
}

function cached(load, limit) {
  const cache = new Map();
  return key => {
    if (!cache.has(key)) {
      if (cache.size >= limit) cache.delete(cache.keys().next().value);
      cache.set(key, load(key).catch(error => { cache.delete(key); throw error; }));
    }
    return cache.get(key);
  };
}

export async function published() {
  const xml = new DOMParser().parseFromString(await (await get(capabilities)).text(), "application/xml");
  const children = (node, name) => [...node.getElementsByTagNameNS("*", name)];
  const id = node => children(node, "Identifier")[0]?.textContent;
  const dates = Object.keys(fields).map(variable => {
    const source = children(xml, "Layer").find(item => id(item) === layer + "/" + variable);
    const time = children(source, "Dimension").find(item => id(item) === "time");
    return children(time, "Value").map(item => item.textContent.slice(0, 7)).filter(s => /^\d{4}-\d{2}$/.test(s));
  });
  const months = dates[0].filter(m => dates[1].includes(m)).sort();
  if (!months.length) throw new Error("No shared months");
  const tile = cached(async url => createImageBitmap(await (await get(url)).blob()), 8);
  const point = cached(async url => (await get(url)).json(), 180);
  return {
    months,
    note:"Copernicus Marine receives the selected grid point, month and depth.",
    async value(state) { return parseValue(await point(pointURL(state)), state); },
    async map(state) {
      const halves = await Promise.all([0, 1].map(half => tile(mapURL(state, half))));
      return ctx => halves.forEach((image, i) => ctx.drawImage(image, i * 512, 0, 512, 512));
    },
  };
}

export async function archived() {
  const base = "./data/world/";
  const meta = await (await get(base + "index.json")).json();
  if (meta.dataset !== DATASET || meta.depths.join() !== "1,100") throw new Error("Unexpected archive");
  const yearData = cached(async year => {
    const response = await get(base + year + ".bin?v=" + meta.retrieved);
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    const data = new Int16Array(await new Response(stream).arrayBuffer());
    if (data.length !== meta.years[year].length * samples * 4) throw new Error("Incomplete year");
    return data;
  }, 3);
  async function grid(state) {
    const year = state.month.slice(0, 4);
    return frame(await yearData(year), meta.years[year].indexOf(state.month), state);
  }
  return {
    months:Object.values(meta.years).flat().sort(),
    note:"Copernicus Marine snapshot updated " + meta.retrieved + " UTC. Point selection and calculations stay in your browser.",
    async value(state) {
      const sample = (await grid(state))[state.point.index];
      return sample === -32768 ? null : sample / 100;
    },
    async map(state) {
      const values = await grid(state);
      const f = fields[state.quantity];
      const surface = document.createElement("canvas");
      surface.width = 360;
      surface.height = 180;
      const brush = surface.getContext("2d");
      const ramp = brush.createLinearGradient(0,0,256,0);
      f.colours.forEach((c,i) => ramp.addColorStop(i/(f.colours.length-1),c));
      brush.fillStyle = ramp;
      brush.fillRect(0,0,256,1);
      const colours = new Uint32Array(brush.getImageData(0,0,256,1).data.buffer);
      const image = brush.createImageData(360,180);
      const pixels = new Uint32Array(image.data.buffer);
      values.forEach((v,index) => {
        if (v === -32768) return;
        const slot = Math.max(0, Math.min(255, Math.round((v/100-f.min)*255/(f.max-f.min))));
        pixels[(166 - Math.floor(index/360)) * 360 + index%360] = colours[slot];
      });
      brush.putImageData(image,0,0);
      return ctx => { ctx.imageSmoothingEnabled = false; ctx.drawImage(surface,0,0,1024,512); };
    },
  };
}
