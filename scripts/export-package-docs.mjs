import { readFile, writeFile } from "node:fs/promises";

// Input shape: content/reference/stdlib.json with an optional graph object.
// A separate graph JSON file can be passed as the fourth argument.
const [input, output, locale = "en", graphFile] = process.argv.slice(2);

if (!input || !output || !["en", "fa"].includes(locale)) {
  console.error("Usage: node scripts/export-package-docs.mjs <input.json> <output.html> [en|fa] [graph.json]");
  process.exit(1);
}

const copy = {
  en: {
    title: "Package documentation", modules: "Modules", index: "Declaration index",
    source: "Source", search: "Search declarations", example: "Example", empty: "No declarations match.",
    groups: { function: "Functions", struct: "Structs", interface: "Interfaces", constant: "Constants" },
    reference: "Reference", graph: "Graph", packageViews: "Package views",
    inspector: "Effect System", overview: "Overview", node: "Node details", references: "References",
    effects: "Effects used", properties: "Properties", connections: "Graph connections", codeRefs: "Code references",
    selectNode: "Select a node on the graph.", unavailable: "No data available yet.", emptyGraph: "This package has no graph data yet.",
    zoomIn: "Zoom in", zoomOut: "Zoom out", reset: "Reset view", moveTools: "Move graph toolbar",
  },
  fa: {
    title: "مستندات پکیج", modules: "ماژول‌ها", index: "نمایهٔ اعضا",
    source: "کد منبع", search: "جست‌وجوی اعضا", example: "مثال", empty: "عضوی پیدا نشد.",
    groups: { function: "توابع", struct: "ساختارها", interface: "رابط‌ها", constant: "ثابت‌ها" },
    reference: "مرجع", graph: "گراف", packageViews: "نماهای پکیج",
    inspector: "سیستم اثرها", overview: "نمای کلی", node: "جزئیات گره", references: "ارجاع‌ها",
    effects: "اثرهای استفاده‌شده", properties: "ویژگی‌ها", connections: "ارتباط‌های گراف", codeRefs: "ارجاع‌های کد",
    selectNode: "یک گره را روی گراف انتخاب کنید.", unavailable: "هنوز داده‌ای در دسترس نیست.", emptyGraph: "هنوز دادهٔ گراف برای این پکیج در دسترس نیست.",
    zoomIn: "بزرگ‌نمایی", zoomOut: "کوچک‌نمایی", reset: "بازنشانی نما", moveTools: "جابه‌جایی نوار ابزار گراف",
  },
}[locale];

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);
const localize = (value) => typeof value === "string" ? value : value?.[locale] ?? value?.en ?? "";
const code = (text) => `<code dir="ltr">${escape(text)}</code>`;

function readGraph(graph) {
  if (graph == null) return { nodes: [], edges: [] };
  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    throw new Error("The graph must contain nodes and edges arrays.");
  }
  const ids = new Set();
  for (const node of graph.nodes) {
    if (typeof node?.id !== "string" || !node.id || typeof node.label !== "string" || ids.has(node.id)) {
      throw new Error("Graph nodes need a unique id and a label.");
    }
    ids.add(node.id);
  }
  for (const edge of graph.edges) {
    if (!ids.has(edge?.from) || !ids.has(edge.to) || edge.from === edge.to) {
      throw new Error("Each graph edge must connect two distinct node IDs.");
    }
  }
  return graph;
}

function tabsMarkup(id, label, tabs) {
  return `<div role="tablist" aria-label="${escape(label)}" data-tablist>
  ${tabs.map(([key, title], i) => `<button type="button" role="tab" id="${id}-tab-${key}" aria-controls="${id}-${key}" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${escape(title)}</button>`).join("")}
</div>`;
}

// This function is embedded in the generated HTML and runs without dependencies.
function setupGraph() {
  const { graph, copy } = JSON.parse(document.getElementById("graph-data").textContent);
  const get = (id) => document.getElementById(id);
  const create = (tag, text) => {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    return element;
  };

  function activate(tab, focus = false) {
    for (const button of tab.closest("[data-tablist]").children) {
      const active = button === tab;
      button.setAttribute("aria-selected", active);
      button.tabIndex = active ? 0 : -1;
      get(button.getAttribute("aria-controls")).hidden = !active;
    }
    if (focus) tab.focus();
  }

  for (const list of document.querySelectorAll("[data-tablist]")) {
    const tabs = Array.from(list.children);
    const direction = getComputedStyle(list).direction === "rtl" ? -1 : 1;
    for (const tab of tabs) tab.addEventListener("click", () => activate(tab));
    list.addEventListener("keydown", (event) => {
      const index = tabs.indexOf(event.target);
      if (index < 0) return;
      const next = {
        ArrowLeft: (index - direction + tabs.length) % tabs.length,
        ArrowRight: (index + direction + tabs.length) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (next == null) return;
      event.preventDefault();
      activate(tabs[next], true);
    });
  }
  window.addEventListener("hashchange", () => {
    const target = get(location.hash.slice(1));
    if (!target || !get("package-reference").contains(target)) return;
    activate(get("package-tab-reference"));
    target.scrollIntoView();
  });

  function showList(panel, title, items) {
    panel.append(create("h3", title));
    if (!items.length) {
      panel.append(create("p", copy.unavailable));
      return;
    }
    const list = create("ul");
    for (const item of items) list.append(create("li", item));
    panel.append(list);
  }

  const effects = (node) => Array.isArray(node.effects)
    ? node.effects.filter((effect) => typeof effect === "string")
    : [];
  showList(get("inspect-overview"), copy.effects, [...new Set(graph.nodes.flatMap(effects))]);
  const details = get("inspect-node");
  const references = get("inspect-references");
  details.append(create("p", copy.selectNode));
  references.append(create("p", copy.selectNode));

  if (!graph.nodes.length) {
    get("graph-empty").hidden = false;
    return;
  }

  const viewport = get("graph-viewport");
  const world = get("graph-world");
  const tools = get("graph-tools");
  const handle = get("graph-handle");
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const palette = new Map([["red", "#e48282"], ["orange", "#edaa70"], ["yellow", "#dbd953"], ["white", "#bcbcbc"]]);
  const positions = new Map(graph.nodes.map((node, i) => {
    const angle = i * Math.PI * 2 / graph.nodes.length - Math.PI / 2;
    const radius = graph.nodes.length === 1 ? 0 : Math.max(94, graph.nodes.length * 23);
    return [node.id, { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }];
  }));
  const place = (element, x, y) => {
    element.style.left = x + "px";
    element.style.top = y + "px";
  };
  const edgeElements = graph.edges.map(({ from, to }) => {
    const edge = create("span");
    edge.className = "edge";
    edge.setAttribute("aria-hidden", "true");
    const start = positions.get(from);
    const end = positions.get(to);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    place(edge, start.x, start.y);
    edge.style.width = Math.hypot(dx, dy) + "px";
    edge.style.transform = "rotate(" + Math.atan2(dy, dx) + "rad)";
    world.append(edge);
    return { from, to, edge };
  });
  const buttons = new Map();

  function selectNode(node) {
    for (const [id, button] of buttons) button.setAttribute("aria-pressed", id === node.id);
    const matches = edgeElements.filter(({ from, to, edge }) => {
      const connected = from === node.id || to === node.id;
      edge.classList.toggle("highlight", connected);
      return connected;
    });
    details.replaceChildren(create("h3", node.label), create("code", node.id));
    showList(details, copy.effects, effects(node));
    const properties = Array.isArray(node.properties) ? node.properties : [];
    showList(details, copy.properties, properties
      .filter((item) => typeof item?.name === "string" && typeof item.value === "string")
      .map(({ name, value }) => name + ": " + value));
    references.replaceChildren(create("h3", node.label));
    const refs = Array.isArray(node.references) ? node.references : [];
    showList(references, copy.codeRefs, refs
      .filter((item) => typeof item?.name === "string")
      .map(({ name, kind }) => typeof kind === "string" ? name + " (" + kind + ")" : name));
    showList(references, copy.connections, matches
      .map(({ from, to }) => nodeById.get(from).label + " → " + nodeById.get(to).label));
    activate(get("inspect-tab-node"));
  }

  for (const [index, node] of graph.nodes.entries()) {
    const wrap = create("div");
    wrap.className = "graph-node";
    const point = positions.get(node.id);
    place(wrap, point.x, point.y);
    const accent = palette.get(node.color);
    if (accent) wrap.style.setProperty("--node-color", accent);
    const button = create("button", node.label);
    button.type = "button";
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => selectNode(node));
    const preview = create("div", node.label);
    preview.id = "node-preview-" + index;
    preview.className = "preview";
    preview.setAttribute("role", "tooltip");
    const description = typeof node.preview === "string" && node.preview ? node.preview : node.id;
    preview.append(create("br"), create("span", description));
    button.setAttribute("aria-describedby", preview.id);
    wrap.append(button, preview);
    world.append(wrap);
    buttons.set(node.id, button);
  }

  let x = 0, y = 0, zoom = 1;
  function render() {
    world.style.transform = "translate(" + x + "px," + y + "px) scale(" + zoom + ")";
    get("zoom-level").textContent = Math.round(zoom * 100) + "%";
    get("zoom-in").disabled = zoom === 2.5;
    get("zoom-out").disabled = zoom === 0.4;
  }
  function changeZoom(delta) {
    zoom = Math.min(2.5, Math.max(0.4, Math.round((zoom + delta) * 100) / 100));
    render();
  }
  get("zoom-in").addEventListener("click", () => changeZoom(0.2));
  get("zoom-out").addEventListener("click", () => changeZoom(-0.2));
  get("reset-view").addEventListener("click", () => {
    x = 0; y = 0; zoom = 1;
    render();
  });

  function addDrag(element, start, move) {
    let drag;
    element.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const origin = start(event);
      if (!origin) return;
      drag = { origin, id: event.pointerId, x: event.clientX, y: event.clientY };
      element.setPointerCapture(event.pointerId);
    });
    element.addEventListener("pointermove", (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      move(drag.origin[0] + event.clientX - drag.x, drag.origin[1] + event.clientY - drag.y);
    });
    const stop = (event) => { if (drag?.id === event.pointerId) drag = undefined; };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) element.addEventListener(type, stop);
  }

  const movement = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] };
  addDrag(viewport, (event) => event.target.closest("button, .tools") ? null : [x, y], (left, top) => {
    x = left; y = top;
    render();
  });
  function moveTools(left, top) {
    const maxX = Math.max(0, viewport.clientWidth - tools.offsetWidth);
    const maxY = Math.max(0, viewport.clientHeight - tools.offsetHeight);
    place(tools, Math.min(maxX, Math.max(0, left)), Math.min(maxY, Math.max(0, top)));
  }
  addDrag(handle, () => [tools.offsetLeft, tools.offsetTop], moveTools);
  handle.addEventListener("keydown", (event) => {
    const shift = movement[event.key];
    if (!shift) return;
    event.preventDefault();
    moveTools(tools.offsetLeft + shift[0], tools.offsetTop + shift[1]);
  });
  viewport.addEventListener("keydown", (event) => {
    if (event.target !== viewport) return;
    const shift = movement[event.key];
    if (!shift) return;
    event.preventDefault();
    x += shift[0]; y += shift[1];
    render();
  });
  window.addEventListener("resize", () => {
    if (viewport.clientWidth) moveTools(tools.offsetLeft, tools.offsetTop);
  });
  tools.hidden = false;
  render();
}

function makeHtml(data, graph) {
  if (typeof data?.name !== "string" || !Array.isArray(data.modules)) {
    throw new Error("The input must contain a package name and a modules array.");
  }
  const modules = data.modules.map((module, moduleIndex) => {
    if (typeof module?.path !== "string" || !Array.isArray(module.items)) {
      throw new Error("Each module must contain a path and an items array.");
    }
    const id = `module-${moduleIndex}`;
    const groups = new Map();
    for (const [itemIndex, item] of module.items.entries()) {
      if (typeof item?.name !== "string" || typeof item.kind !== "string" || typeof item.signature !== "string") {
        throw new Error("Each item must contain a name, kind, and signature.");
      }
      if (!groups.has(item.kind)) groups.set(item.kind, []);
      groups.get(item.kind).push({ ...item, anchor: `${id}-${itemIndex}` });
    }
    return { ...module, anchor: id, groups };
  });
  const groupName = (kind) => escape(Object.hasOwn(copy.groups, kind) ? copy.groups[kind] : kind);
  const moduleIndex = modules.map((module) => `<li><a href="#${module.anchor}">${code(module.path)}</a></li>`).join("");
  const declarations = modules.map((module) => `
    <section id="${module.anchor}" data-module>
      <h2>${code(module.path)}</h2><p>${escape(localize(module.description))}</p>
      ${[...module.groups].map(([kind, items]) => `<section data-group><h3>${groupName(kind)}</h3>
        ${items.map((item) => `<article id="${item.anchor}" data-declaration>
          <h4><a href="#${item.anchor}">${code(item.name)}</a></h4>
          <p>${escape(localize(item.description))}</p><pre dir="ltr">${code(item.signature)}</pre>
          ${item.example ? `<p><strong>${copy.example}</strong></p><pre dir="ltr">${code(item.example)}</pre>` : ""}
        </article>`).join("")}</section>`).join("")}
    </section>`).join("");
  const declarationIndex = modules.map((module) => `<section>
    <a href="#${module.anchor}">${code(module.path)}</a>
    ${[...module.groups].map(([kind, items]) => `<p>${groupName(kind)}</p><ul>
      ${items.map((item) => `<li><a href="#${item.anchor}">${code(item.name)}</a></li>`).join("")}
    </ul>`).join("")}</section>`).join("");
  const source = typeof data.source === "string" && /^https?:\/\//i.test(data.source)
    ? `<p><a href="${escape(data.source)}">${copy.source}</a></p>` : "";

  return `<!doctype html>
<html lang="${locale}" dir="${locale === "fa" ? "rtl" : "ltr"}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(data.name)} · ${copy.title}</title>
<style>
:root { color-scheme:light dark; --bg:#fff; --text:#1c1917; --muted:#f5f5f4; --border:#ddd6d3; --accent:#8c4a2e; }
@media(prefers-color-scheme:dark) { :root { --bg:#121212; --text:#f5f5f4; --muted:#202020; --border:#3b3531; --accent:#e6a080; } }
* { box-sizing:border-box; } body { margin:0; background:var(--bg); color:var(--text); font:1rem/1.55 system-ui,sans-serif; }
header { background:var(--muted); border-bottom:1px solid var(--border); }
header>div, .layout { max-width:90rem; margin:auto; padding:1.5rem; }
h1,h2,h3,h4,p { margin:0 0 .6rem; } h1 { font-size:2rem; }
a { color:var(--accent); text-underline-offset:.18em; } code { overflow-wrap:anywhere; }
input { width:min(100%,34rem); margin-top:.65rem; padding:.65rem .8rem; font:inherit; border:1px solid var(--border); border-radius:.45rem; background:var(--bg); color:var(--text); }
.layout { display:grid; grid-template-columns:13rem minmax(0,1fr) 11rem; gap:1.5rem; align-items:start; }
nav { position:sticky; top:1rem; max-height:calc(100dvh - 2rem); overflow:auto; padding:1rem; border:1px solid var(--border); border-radius:.6rem; }
nav ul { list-style:none; margin:0 0 .8rem; padding:0; font-size:.9rem; }
nav p { font-size:.85rem; margin:.5rem 0 .25rem; }
main>section { margin-bottom:2rem; } main [data-group] { margin-top:1.2rem; }
article { padding:.85rem 0; border-top:1px solid var(--border); }
article:target { background:var(--muted); } article p { white-space:pre-line; }
pre { margin:.5rem 0; overflow:auto; padding:.75rem; background:var(--muted); border-radius:.4rem; }
pre code { overflow-wrap:normal; } :target { scroll-margin-top:1rem; }
@media(max-width:65rem) { .layout { grid-template-columns:12rem minmax(0,1fr); } .index { display:none; } }
@media(max-width:44rem) { .layout { grid-template-columns:minmax(0,1fr); } nav { position:static; } }
[hidden] { display:none !important; }
.package-heading { padding-bottom:0; }
[role="tablist"] { display:flex; flex-wrap:wrap; border-bottom:1px solid var(--border); }
[role="tablist"] button { border:0; padding:.65rem 1rem; cursor:pointer; color:inherit; font:inherit; background:transparent; }
[role="tablist"] button[aria-selected="true"] { background:var(--muted); box-shadow:inset 0 -2px var(--accent); }
.studio { display:grid; grid-template-columns:minmax(13rem,20rem) minmax(0,1fr); min-height:34rem; height:calc(100dvh - 8rem); }
.inspector { min-width:0; overflow:auto; border-right:1px solid var(--border); }
.inspector h2 { font-size:1rem; margin:0; padding:.75rem 1rem; border-bottom:1px solid var(--border); }
.inspector [role="tablist"] button { flex:1; padding:.5rem .3rem; font-size:.85rem; }
.inspector [role="tabpanel"] { padding:1rem; overflow-wrap:anywhere; }
.inspector h3 { font-size:1rem; } .inspector ul { padding-inline-start:1.2rem; }
.viewport { position:relative; overflow:hidden; touch-action:none; cursor:grab; }
.viewport:active { cursor:grabbing; }
.world { position:absolute; left:50%; top:50%; }
.edge { position:absolute; height:1px; background:var(--border); transform-origin:left; pointer-events:none; }
.edge.highlight { background:var(--accent); }
.edge::after { content:""; position:absolute; top:0; left:62%; width:.3rem; height:.3rem; border-right:1px solid var(--border); border-top:1px solid var(--border); transform:translateY(-50%) rotate(45deg); }
.edge.highlight::after { border-color:var(--accent); }
.graph-node { position:absolute; z-index:1; transform:translate(-50%,-50%); }
.graph-node button { max-width:9rem; overflow-wrap:anywhere; padding:.45rem .7rem; color:var(--text); font:inherit; font-size:.85rem; background:color-mix(in srgb,var(--node-color,var(--bg)) 15%,var(--bg)); border:1px solid color-mix(in srgb,var(--node-color,var(--border)) 38%,var(--border)); border-radius:.45rem; cursor:pointer; }
.graph-node button[aria-pressed="true"] { border-color:var(--accent); }
.graph-node:hover,.graph-node:focus-within { z-index:2; }
.preview { position:absolute; bottom:calc(100% + .45rem); left:50%; transform:translateX(-50%); display:none; width:max-content; max-width:12rem; overflow-wrap:anywhere; background:var(--bg); border:1px solid var(--border); border-radius:.4rem; padding:.4rem .65rem; font-size:.8rem; box-shadow:0 .35rem 1rem #0002; pointer-events:none; }
.graph-node:hover .preview,.graph-node:focus-within .preview { display:block; }
.tools { position:absolute; z-index:3; display:grid; top:.75rem; left:.75rem; padding:.3rem; text-align:center; background:var(--bg); border:1px solid var(--border); border-radius:.5rem; }
.tools button { width:2rem; height:2rem; border:0; border-radius:.3rem; font:inherit; color:inherit; background:transparent; cursor:pointer; }
.tools button:hover { background:var(--muted); } .tools button[data-handle] { cursor:move; }
.tools output { font-size:.75rem; } .canvas-message { position:absolute; inset:0; display:grid; place-items:center; margin:1rem; text-align:center; pointer-events:none; }
@media(max-width:44rem) { .studio { height:auto; grid-template-columns:minmax(0,1fr); } .viewport { min-height:26rem; grid-row:1; } .inspector { border:0; border-top:1px solid var(--border); } }
</style>
<header><div class="package-heading"><h1>${escape(data.name)} · ${copy.title}</h1>
${tabsMarkup("package", copy.packageViews, [["reference", copy.reference], ["graph", copy.graph]])}</div></header>
<section id="package-reference" role="tabpanel" aria-labelledby="package-tab-reference">
<div class="layout">
<nav aria-label="${copy.modules}"><h2>${copy.modules}</h2><ul>${moduleIndex}</ul>${source}</nav>
<main><input hidden type="search" id="search" placeholder="${copy.search}" aria-label="${copy.search}"><p hidden id="empty" role="status">${copy.empty}</p>${declarations}</main>
<nav class="index" aria-label="${copy.index}"><h2>${copy.index}</h2>${declarationIndex}</nav>
</div>
</section>
<section id="package-graph" role="tabpanel" aria-labelledby="package-tab-graph" hidden>
  <div class="studio" dir="ltr">
    <aside class="inspector" dir="${locale === "fa" ? "rtl" : "ltr"}">
      <h2>${copy.inspector}</h2>
      ${tabsMarkup("inspect", copy.inspector, [["overview", copy.overview], ["node", copy.node], ["references", copy.references]])}
      <section id="inspect-overview" role="tabpanel" aria-labelledby="inspect-tab-overview" tabindex="0"></section>
      <section id="inspect-node" role="tabpanel" aria-labelledby="inspect-tab-node" tabindex="0" hidden></section>
      <section id="inspect-references" role="tabpanel" aria-labelledby="inspect-tab-references" tabindex="0" hidden></section>
    </aside>
    <div id="graph-viewport" class="viewport" role="region" aria-label="${copy.graph}" tabindex="0">
      <div id="graph-world" class="world"></div>
      <p id="graph-empty" class="canvas-message" dir="auto" hidden>${copy.emptyGraph}</p>
      <div id="graph-tools" class="tools" hidden>
        <button type="button" id="graph-handle" data-handle title="${copy.moveTools}" aria-label="${copy.moveTools}">⠿</button>
        <button type="button" id="zoom-in" title="${copy.zoomIn}" aria-label="${copy.zoomIn}">+</button>
        <output id="zoom-level">100%</output>
        <button type="button" id="zoom-out" title="${copy.zoomOut}" aria-label="${copy.zoomOut}">−</button>
        <button type="button" id="reset-view" title="${copy.reset}" aria-label="${copy.reset}">↺</button>
      </div>
    </div>
  </div>
</section>
<script type="application/json" id="graph-data">${JSON.stringify({ graph, copy }).replace(/</g, "\\u003c")}</script>
<script>
(${setupGraph.toString()})();
const search = document.getElementById('search');
const modules = Array.from(document.querySelectorAll('[data-module]'));
search.hidden = false;
search.addEventListener('input', () => {
  const query = search.value.trim().toLowerCase();
  let matches = 0;
  for (const module of modules) {
    let moduleMatches = 0;
    for (const group of module.querySelectorAll('[data-group]')) {
      let groupMatches = 0;
      for (const item of group.querySelectorAll('[data-declaration]')) {
        item.hidden = !(module.querySelector('h2').textContent + '::' + item.textContent).toLowerCase().includes(query);
        if (!item.hidden) groupMatches++;
      }
      group.hidden = Boolean(query) && groupMatches === 0;
      moduleMatches += groupMatches;
    }
    module.hidden = Boolean(query) && moduleMatches === 0;
    matches += moduleMatches;
  }
  document.getElementById('empty').hidden = !query || matches > 0;
});
document.addEventListener('click', (event) => {
  if (search.value && event.target.closest('a[href^="#"]')) {
    search.value = '';
    search.dispatchEvent(new Event('input'));
  }
});
</script>
</html>`;
}

try {
  const data = JSON.parse(await readFile(input, "utf8"));
  const graph = readGraph(graphFile ? JSON.parse(await readFile(graphFile, "utf8")) : data.graph);
  await writeFile(output, makeHtml(data, graph), "utf8");
} catch (error) {
  console.error(`Unable to export package documentation: ${error.message}`);
  process.exitCode = 1;
}
