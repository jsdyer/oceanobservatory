// Keep both explorers and the shared header mounted when switching sources.
const canada = document.getElementById("canada");
const world = document.getElementById("world");
const localLink = document.getElementById("canada-link");
const worldLink = document.getElementById("world-link");

function showWorld(active) {
  canada.hidden = active;
  world.hidden = !active;
  const [show, hide] = active ? [worldLink, localLink] : [localLink, worldLink];
  show.setAttribute("aria-current", "page");
  hide.removeAttribute("aria-current");
  if (active) import("./world.mjs");
  else import("./app.mjs?v=2");
  window.dispatchEvent(new Event("resize"));
}

for (const link of [localLink, worldLink]) {
  link.addEventListener("click", event => {
    if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    if (link.hasAttribute("aria-current")) return;
    (world.hidden ? localLink : worldLink).href = location.href;
    history.replaceState(null, "", link.href);
    showWorld(link === worldLink);
  });
}
showWorld(new URL(location.href).searchParams.get("view") === "world");
