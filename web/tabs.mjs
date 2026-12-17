// Keep each explorer and the shared header mounted while switching sources.
const views = {
  canada: "./app.mjs?v=2",
  world: "./world.mjs",
  memory: "./atlas.mjs?v=3",
  waves: "./waves.mjs",
  plastics: "./plastics.mjs",
};
const link = id => document.getElementById(id + "-link");
let current;

function show(id) {
  current = id;
  for (const key of Object.keys(views)) {
    document.getElementById(key).hidden = key !== id;
    if (key === id) link(key).setAttribute("aria-current", "page");
    else link(key).removeAttribute("aria-current");
  }
  import(views[id]);
  window.dispatchEvent(new Event("resize"));
}

for (const id of Object.keys(views)) {
  link(id).addEventListener("click", event => {
    if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    if (current === id) return;
    link(current).href = location.href;
    history.replaceState(null, "", link(id).href);
    show(id);
  });
}
const initial = new URL(location.href).searchParams.get("view");
show(Object.hasOwn(views, initial) ? initial : "canada");
