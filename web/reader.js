import { marked } from "marked";
import { sourceForSave, connectorInfo } from "./notebook.js";
import DOMPurify from "dompurify";
import {
  LibraryBig,
  Search,
  SquarePen,
  CircleEllipsis,
  Plug,
  Tags,
  Quote,
  Hash,
  SlidersHorizontal,
  Plus,
  Ellipsis,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Bookmark,
  X,
  Check,
  Settings2,
  Inbox,
  Trash2,
  Download,
  RefreshCw,
  Pencil,
  History,
  BookPlus,
  Link2,
  ImagePlus,
  Feather,
  FileText,
  Eye,
  ArrowUpRight,
  RotateCcw,
  Copy,
  LogOut,
  Minus,
  ListFilter,
  Sun,
  Moon,
} from "lucide";
const $ = (s) => document.querySelector(s),
  app = $("#app"),
  modal = $("#modal");
const esc = (v = "") =>
  String(v ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const uuid = () => crypto.randomUUID();
const icons = {
  LibraryBig,
  Search,
  SquarePen,
  CircleEllipsis,
  Plug,
  Tags,
  Quote,
  Hash,
  SlidersHorizontal,
  Plus,
  Ellipsis,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Bookmark,
  X,
  Check,
  Settings2,
  Inbox,
  Trash2,
  Download,
  RefreshCw,
  Pencil,
  History,
  BookPlus,
  Link2,
  ImagePlus,
  Feather,
  FileText,
  Eye,
  ArrowUpRight,
  RotateCcw,
  Copy,
  LogOut,
  Minus,
  ListFilter,
  Sun,
  Moon,
};
function icon(name, size = 19, fill = false) {
  const parts = icons[name];
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${parts
    .map(([tag, p]) =>
      `<${tag} ${Object.entries(p)
        .map(([k, v]) => k + '="' + esc(v) + '"')
        .join(" ")}/ >`.replace("/ >", "/>"),
    )
    .join("")}</svg>`;
}
const btn = (action, name, label, cls = "icon", extra = "", size = 19) =>
  `<button type="button" class="${cls}" data-do="${action}" title="${esc(label)}" aria-label="${esc(label)}" ${extra}>${name ? icon(name, size) : ""}${cls.split(" ").includes("icon") ? "" : `<span>${esc(label)}</span>`}</button>`;
const paperNames = {
  plain: "Plain",
  dotted: "Dotted",
  ruled: "Ruled",
  grid: "Grid",
};
const covers = {
  forest: "Forest",
  ink: "Black",
  clay: "Terracotta",
  ocean: "Atlantic",
  plum: "Mulberry",
  ochre: "Ochre",
};
const kinds = [
  "observation",
  "quotation",
  "reflection",
  "question",
  "synthesis",
];
const sourceTypes = [
  "book",
  "article",
  "video",
  "film",
  "social",
  "conversation",
  "experience",
  "other",
];
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const opts = (values, selected) =>
  values
    .map(
      (v) =>
        `<option value="${esc(v)}" ${v === selected ? "selected" : ""}>${esc(cap(v))}</option>`,
    )
    .join("");
const roman = (n) => {
  let r = "";
  for (const [k, v] of [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ]) {
    while (n >= k) {
      r += v;
      n -= k;
    }
  }
  return r;
};
const when = (date) =>
  new Date(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const shorten = (s, n = 75) => {
  const t = s
    .replace(/^#+\s*|^>\s*/, "")
    .split("\n")[0]
    .replace(/[*_`~=]/g, "");
  return t.length > n ? t.slice(0, n) + "…" : t;
};
const prefs = {
  get(name, def) {
    try {
      return JSON.parse(localStorage.getItem("book." + name)) ?? def;
    } catch {
      return def;
    }
  },
  set(name, val) {
    try {
      localStorage.setItem("book." + name, JSON.stringify(val));
    } catch {}
  },
};
let font = prefs.get("font", "serif"),
  size = prefs.get("size", 1),
  dark = prefs.get("dark", false);
const sample = [
  [
    "2026-10-12",
    "reflection",
    ["attention", "walking"],
    `# On paying attention

I’ve walked the same path for three years and only today noticed the pear tree leaning over the fence.

I wonder how much of a familiar place I’ve stopped seeing. Tomorrow I’ll take the same route with ==one small assignment== in mind.

> Find something that was here yesterday and will still be here tomorrow.`,
  ],
  [
    "2026-10-13",
    "observation",
    ["birds", "field notes"],
    `He stayed on the branch for the length of one breath. Long enough to see that the black of his cap and the black of his throat never quite meet.`,
  ],
  [
    "2026-10-15",
    "question",
    ["reading", "memory"],
    `# In the margins

Why do I remember where a sentence was on the page long after I’ve forgotten the sentence itself?

I can still see a thick blue line, a bent corner, and a circle around a word on the bottom left.

*What else does a book remember for us?*`,
  ],
  [
    "2026-10-16",
    "observation",
    ["walking", "sound"],
    `# Before the train

This morning I heard the crossing before I heard the train. There was a short interval when the little bell seemed to be ringing for an empty road.

A list of things that arrive before their causes are visible

- The smell of rain
- The light at the bend in a tunnel
- A dog’s ears turning toward the door`,
  ],
  [
    "2026-10-18",
    "reflection",
    ["design", "practice"],
    `# The second sketch

The first drawing is a record of what I think a thing looks like. The second is a collection of corrections.

Today the chair legs got shorter, the seat got deeper, and the back of the chair leaned a good deal further away from me.

==Keep both drawings.==`,
  ],
  [
    "2026-10-19",
    "observation",
    ["garden", "seasons"],
    `# A late harvest

Seven pears in the grass. Three still on the tree.

A neighbour came out with a cloth bag and asked if I’d like some. We picked up the ones on the ground first.

*Pears for the kitchen windowsill. The two softest for breakfast.*`,
  ],
  [
    "2026-10-21",
    "question",
    ["memory", "language"],
    `# A small experiment

Can I describe the walk home without naming a single street?

Start at the wall that gives off heat in the evening. Follow the smell of bread until you reach the corner where the pavement changes colour.

Turn when you hear the river.`,
  ],
  [
    "2026-10-24",
    "synthesis",
    ["attention", "practice"],
    `# Things worth repeating

1. Take a familiar path.
2. Bring home one particular detail.
3. Write it down before looking it up.
4. Go back next week.

The pear tree is nearly bare now. I can see the neighbour’s kitchen through the branches.`,
  ],
].map(([d, kind, topics, body], i) => ({
  entry_id: "sample-" + i,
  volume: 0,
  page: i + 1,
  kind,
  topics,
  body,
  excerpt: body,
  created_at: d + "T14:00:00Z",
  bookmarked: prefs.get("sample-mark-" + i, i === 1),
  sample: true,
}));
const specimen = {
  volume: 0,
  title: "Field Notes",
  pages: sample.length,
  saved: sample.length,
  capacity: 96,
  cover: "ink",
  paper: prefs.get("paper", "dotted"),
};
let mode = "site",
  shelf,
  book,
  items = [],
  page = 1,
  focusPage = 1,
  pages = [],
  turnSeq = 0,
  timer,
  dialogId = 0,
  dirty = false,
  followLatest = false;
const single = matchMedia("(max-width: 820px), (max-aspect-ratio: 5/6)");
const spread = () => (single.matches ? 1 : 2);
const volumeOf = (n) =>
  n === 0 ? specimen : shelf.volumes.find((v) => v.volume === n);
function toast(msg) {
  clearTimeout(timer);
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("visible");
  timer = setTimeout(() => t.classList.remove("visible"), 3400);
}
async function api(name, args = {}) {
  const get = name === "session";
  const res = await fetch("/api/" + name, {
    method: get ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Commonplacing": "reader",
    },
    body: get ? undefined : JSON.stringify(args),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) {
    let error = new Error(
      data.message || "Your book is unavailable. Try again.",
    );
    error.status = res.status;
    error.code = data.code;
    throw error;
  }
  return data;
}
let pendingOp;
async function write(name, payload) {
  const label = JSON.stringify([name, payload]);
  if (pendingOp?.label !== label) pendingOp = { key: uuid(), label };
  const result = await api(name, { key: pendingOp.key, ...payload });
  pendingOp = null;
  return result;
}
function markdown(source) {
  const raw = marked.parse(source, { breaks: true, gfm: true });
  const clean = DOMPurify.sanitize(raw, {
    ALLOWED_TAGS: [
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "p",
      "blockquote",
      "ul",
      "ol",
      "li",
      "hr",
      "br",
      "em",
      "strong",
      "del",
      "a",
      "code",
      "pre",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "mark",
      "input",
    ],
    ALLOWED_ATTR: ["href", "type", "checked", "disabled", "start"],
    ALLOW_DATA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  });
  for (const a of clean.querySelectorAll("a")) {
    if (!/^https?:\/\//i.test(a.getAttribute("href") || "")) {
      a.removeAttribute("href");
      continue;
    }
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  for (const field of clean.querySelectorAll("input")) {
    if (field.type !== "checkbox") field.remove();
    else field.disabled = true;
  }
  const walker = document.createTreeWalker(clean, NodeFilter.SHOW_TEXT),
    nodes = [];
  while (walker.nextNode())
    if (
      walker.currentNode.textContent.includes("==") &&
      !walker.currentNode.parentElement?.closest("code,pre")
    )
      nodes.push(walker.currentNode);
  for (const n of nodes)
    n.replaceWith(
      ...n.textContent.split(/==([^=\n]+)==/).map((part, i) => {
        if (!(i % 2)) return document.createTextNode(part);
        const m = document.createElement("mark");
        m.textContent = part;
        return m;
      }),
    );
  const host = document.createElement("div");
  host.append(clean);
  return host.innerHTML;
}
function sourceLine(s) {
  if (!s) return "";
  const name =
    [s.creator, s.title, s.locator].filter(Boolean).join(" · ") ||
    s.url ||
    s.type;
  return `<aside class="source">${s.url ? `<a href="${esc(s.url)}" rel="noreferrer noopener" target="_blank">${esc(name)} ${icon("ArrowUpRight", 15)}</a>` : esc(name)}${s.context ? "<br>" + esc(s.context) : ""}${s.attribution === "agent_inferred" ? " · inferred" : ""}</aside>`;
}
function style() {
  document.documentElement.dataset.mode = dark ? "dark" : "light";
  document.documentElement.dataset.font = font;
  document.documentElement.style.setProperty("--size", size);
}
const header = () => `<header class="top">
 <button type="button" class="word" data-do="shelf" title="Bookshelf" aria-label="Commonplacing · Bookshelf"><img src="/wordmark.svg" alt="Commonplacing" width="184" height="37"></button>
 <div class="space"></div>
 ${btn("search", "Search", "Search", "icon", 'aria-keyshortcuts="Meta+k Control+k"', 22)}
 ${btn("more", "CircleEllipsis", shelf.drafts ? "More options · " + shelf.drafts + " drafts" : "More options", "icon more" + (shelf.drafts ? " pending" : ""), 'aria-haspopup="dialog"', 22)}
 ${btn("new", "SquarePen", "New note", "icon new", 'aria-keyshortcuts="n"', 23)}
</header>`;
function ribbon(num) {
  return `<button class="ribbon" data-do="bookmark" title="Remove bookmark" aria-label="Remove bookmark from page ${num}"></button>`;
}
function pageHtml(e, num, side) {
  const folio = `<button class="folio" data-do="go" title="Go to page" aria-label="Page ${num} · Go to page">${num}</button>`;
  if (!e) {
    const deleted = num <= book.pages;
    return `<section class="leaf ${side} blank" aria-label="Page ${num}">
    ${
      deleted
        ? btn("trash-list", "Trash2", "View trash", "invitation")
        : `<button class="blank-page" data-do="new" aria-label="Write on page ${num}">${num === 1 ? "Start writing…" : ""}</button>
       ${num === 1 ? btn("guide", "Plug", "MCP connector", "intro-link", "", 16) : ""}`
    }
    ${num <= book.pages ? folio : ""}</section>`;
  }
  const bird = e.sample && num === 2;
  return `<section aria-label="Page ${num}" class="leaf ${side} ${bird ? "bird" : ""}" data-id="${e.entry_id}">
  ${e.bookmarked ? ribbon(num) : ""}
  <div class="date"><time datetime="${e.created_at}">${when(e.created_at)}</time>
  ${btn("details", "Ellipsis", "Page " + num + " options", "icon")}</div>
  <div class="writing" tabindex="0" aria-label="Page ${num} text">
   ${bird ? `<figure><img draggable="false" alt="Ink sketch of a chickadee perched on a rose branch" src="/chickadee.webp"><figcaption>Black-capped chickadee</figcaption></figure>` : ""}
   ${e.image_id ? `<button data-do="enlarge" class="photo"><img src="/images/${e.image_id}" alt="Attached image"></button>` : ""}
   <div class="md ${e.kind === "quotation" ? "quote" : ""}">${markdown(e.body)}</div>${sourceLine(e.source)}
  </div>
  ${folio}
 </section>`;
}
function draw(dir = 0) {
  style();
  const end = Math.min(Math.max(1, book.pages), page + spread() - 1);
  app.innerHTML = `${header()}<main class="desk">
  <article class="binding ${book.cover} ${dir > 0 ? "nexting" : dir < 0 ? "backing" : ""}" aria-label="${esc(book.title)}">
   <div class="leaves ${book.paper}">${pages.map((e, i) => pageHtml(e, page + i, i ? "right" : "left")).join("")}</div>
  </article>
  <nav class="page-nav" aria-label="Page navigation">
   ${btn("back", "ChevronLeft", "Previous page", "icon turn", page <= 1 ? "disabled" : "", 22)}
   <button class="volume-title" data-do="index" title="Contents" aria-label="Contents · ${esc(book.title)}"><span>${book.volume ? esc(book.title) : "Sample book"}</span>${icon("ChevronDown", 15)}</button>
   ${btn("next", "ChevronRight", "Next page", "icon turn", end >= book.pages ? "disabled" : "", 22)}
   <span class="sr-only" aria-live="polite">${book.pages ? `Page ${page}${end !== page ? " to " + end : ""} of ${book.pages}` : "Blank book"}</span>
  </nav></main>`;
  app.setAttribute("aria-busy", "false");
}
async function openBook(n, pos, dir = 0, reload = false) {
  const seq = ++turnSeq;
  const b = volumeOf(n) ?? volumeOf(shelf.active);
  const index =
    b.volume === 0
      ? sample
      : !reload && book === b
        ? items
        : (await api("contents", { volume: b.volume })).entries;
  const focus = Math.max(
    1,
    Math.min(
      pos || prefs.get("place-" + b.volume, b.volume === 0 ? 1 : b.pages || 1),
      b.pages || 1,
    ),
  );
  const p = spread() === 1 ? focus : focus - ((focus - 1) % 2);
  const entries = await Promise.all(
    Array.from({ length: spread() }, async (_, i) => {
      const item = index.find((x) => x.page === p + i);
      if (!item) return null;
      if (item.sample) return item;
      return (await api("read", { entry_id: item.entry_id })).entry;
    }),
  );
  if (seq !== turnSeq) return;
  book = b;
  items = index;
  page = p;
  focusPage = focus;
  pages = entries;
  followLatest = page + spread() - 1 >= book.pages;
  if (location.hash.startsWith("#book/"))
    history.replaceState(
      null,
      "",
      book.volume ? "#book/" + book.volume + "/" + focus : location.pathname,
    );
  prefs.set("place-" + book.volume, focus);
  prefs.set("volume", book.volume);
  draw(dir);
}
async function refresh(n = book?.volume, pos = page) {
  shelf = await api("shelf");
  await openBook(n ?? shelf.active, pos, 0, true);
}
function turn(d) {
  if (page + d * spread() > book.pages || page + d * spread() < 1) return;
  return openBook(book.volume, page + d * spread(), d);
}
function close(force = false) {
  if (!force && modal.querySelector("form[aria-busy=true]")) return false;
  if (dirty && !force && !confirm("Discard unsaved changes?")) return false;
  dirty = false;
  dialogId++;
  modal.close();
  modal.innerHTML = "";
  return true;
}
function sheet(title, body, cls = "") {
  modal.removeAttribute("style");
  dialogId++;
  dirty = false;
  modal.className = cls;
  modal.innerHTML = `<div class="window"><div class="heading"><h2 id="heading">${esc(title)}</h2>${btn("close", "X", "Close")}</div>${body}<div role="alert" class="error"></div></div>`;
  modal.setAttribute("aria-labelledby", "heading");
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  modal.querySelector("[autofocus]")?.focus();
}
function showError(e) {
  if (modal.open && $(".error")) $(".error").textContent = e.message;
  else toast(e.message || "Couldn’t open your book. Try again.");
}
function popover(title, body, anchor) {
  sheet(title, body, "popover");
  if (!anchor || !anchor.isConnected) return;
  const rect = anchor.getBoundingClientRect();
  const gap = 10;
  const x = Math.max(
    gap,
    Math.min(
      innerWidth - modal.offsetWidth - gap,
      rect.right - modal.offsetWidth,
    ),
  );
  const y = Math.max(
    gap,
    Math.min(innerHeight - modal.offsetHeight - gap, rect.bottom + 6),
  );
  modal.style.left = x + "px";
  modal.style.top = y + "px";
}
function listItem(e, action = "jump") {
  const text = e.excerpt || e.body;
  const first = shorten(text, 90);
  const excerpt = shorten(text.slice(text.indexOf("\n") + 1).trim(), 90);
  const second =
    text.includes("\n") && excerpt && first !== excerpt ? excerpt : "";
  return `<button class="result" data-do="${action}" data-id="${esc(e.entry_id)}" data-vol="${e.volume ?? book.volume}" data-page="${e.page}">
 <strong>${esc(first || second || cap(e.kind))}</strong>
 <small>${when(e.created_at)} ${e.volume ? " · Vol. " + roman(e.volume) : ""}${first && second ? " · " + esc(second) : ""}</small>
 ${e.page ? `<span>${e.bookmarked ? icon("Bookmark", 14, true) : ""} ${e.page}</span>` : ""}</button>`;
}
function index(marks = false, topic = null) {
  const entries = items.filter(
    (e) => (!marks || e.bookmarked) && (!topic || e.topics.includes(topic)),
  );
  const counter = book.pages
    ? `<button data-do="go" class="quiet counter">${icon("Hash", 15)}${page} / ${book.pages}</button>`
    : "";
  sheet(
    topic ? "#" + topic : book.title,
    `<div class="contents-tools">
    ${btn("shelf", "LibraryBig", "Bookshelf", "quiet")}
    <div class="space"></div>${counter}
    ${topic ? btn("index", "X", "Clear filter") : `<button class="icon" data-do="${marks ? "index" : "marks"}" title="Bookmarks" aria-label="Bookmarks" aria-pressed="${marks}">${icon("Bookmark", 19, marks)}</button>`}
    </div>
    <div class="results">${entries.map((e) => listItem(e)).join("") || (marks ? "<p>No bookmarks yet.</p>" : btn("new", "SquarePen", "New note", "menuitem"))}</div>`,
    "contents",
  );
}
function shelfView() {
  sheet(
    "Bookshelf",
    `<div class="shelf-grid">${[...shelf.volumes, specimen]
      .map(
        (
          v,
        ) => `<button class="volume" data-do="open-book" data-vol="${v.volume}">
 <div class="cover ${v.cover}"><span>${v.volume ? "Vol. " + roman(v.volume) : "Sample"}</span><strong>${esc(v.title)}</strong>${icon("Feather", 29)}<i></i></div>
 <span>${v.volume === shelf.active ? "Current · " : ""}${v.pages} / ${v.capacity} pages</span></button>`,
      )
      .join("")}</div>
 <div class="bar">${btn("sync", "RefreshCw", "Refresh books")}<div class="space"></div>${book.volume ? btn("customize", "Pencil", "Edit book", "quiet") : ""}${btn("create", "Plus", "New book", "primary")}</div>`,
    "wide bookshelf",
  );
}
function pattern(name, selected) {
  return `<button class="pattern ${selected === name ? "chosen" : ""}" type="button" data-do="set-paper" data-value="${name}" aria-pressed="${selected === name}"><i class="${name}"></i>${paperNames[name]}</button>`;
}
function appearance() {
  sheet(
    "Appearance",
    `<div class="patterns" role="group" aria-label="Paper">${Object.keys(
      paperNames,
    )
      .map((k) => pattern(k, book.paper))
      .join("")}</div>
    <div class="setting"><span>Typeface</span><div class="segment">${["serif", "sans", "hand"].map((k, i) => `<button data-do="font" data-value="${k}" aria-pressed="${font === k}">${["Serif", "Sans", "Script"][i]}</button>`).join("")}</div></div>
 <div class="setting"><span>Text size</span><div class="segment">${btn("smaller", "Minus", "Smaller text")}<span>${Math.round(size * 100)}%</span>${btn("larger", "Plus", "Larger text")}</div></div>
 <div class="setting"><span>Theme</span><div class="segment"><button data-do="day" aria-label="Day" title="Day" aria-pressed="${!dark}">${icon("Sun")}</button><button data-do="night" aria-label="Night" title="Night" aria-pressed="${dark}">${icon("Moon")}</button></div></div>`,
    "small appearance",
  );
}
function volumeForm(create) {
  const b = create
    ? { title: "", capacity: 96, cover: "forest", paper: "dotted" }
    : book;
  sheet(
    create ? "New book" : "Edit book",
    `<form id="book-form" data-create="${create}">
 <label>Title<input name="title" required maxlength="70" value="${esc(b.title)}" placeholder="A name for your book" autofocus></label>
 <div class="pair"><label>Paper<select name="paper">${opts(Object.keys(paperNames), b.paper)}</select></label>
 <label>Page limit<input name="capacity" type="number" required min="${Math.max(2, Math.ceil((b.pages || 0) / 2) * 2)}" max="384" step="2" value="${b.capacity}"></label></div>
 <fieldset><legend>Cover</legend><div class="swatches">${Object.keys(covers)
   .map(
     (k) =>
       `<label title="${covers[k]}"><input type="radio" name="cover" value="${k}" aria-label="${covers[k]}" ${k === b.cover ? "checked" : ""}><i class="${k}">${icon("Check")}</i></label>`,
   )
   .join("")}</div></fieldset>
 ${!create && b.volume !== shelf.active ? '<label class="inline"><input type="checkbox" name="set_active"> Receive new MCP notes</label>' : ""}
 <p class="muted">A new volume opens when the last page fills.</p>
 <div class="bar">${btn("shelf", null, "Cancel", "quiet")}<button class="primary">${create ? "Create book" : "Save changes"}</button></div></form>`,
  );
}
let editing,
  uploadId,
  selectedFile,
  searchSeq = 0,
  rows = [],
  searchOffset = null;
function panelButton(key, name, title, hasValue = false) {
  return btn(
    "panel",
    name,
    title,
    "icon" + (hasValue ? " has-value" : ""),
    `data-value="${key}" aria-controls="panel-${key}" aria-expanded="false"`,
    21,
  );
}
function editorPanel(key) {
  const f = $("#write-form");
  for (const panel of f.querySelectorAll(".edit-panel")) {
    panel.hidden = panel.id !== "panel-" + key;
  }
  for (const b of f.querySelectorAll('[data-do="panel"]')) {
    b.setAttribute("aria-expanded", b.dataset.value === key);
  }
  const panel = f.querySelector(".edit-panel:not([hidden])");
  if (panel) {
    panel
      .querySelector("input,select:not(:disabled)")
      ?.focus({ preventScroll: true });
    panel.scrollIntoView({ block: "nearest" });
  } else if (!f.elements.body.hidden) f.elements.body.focus();
}
// Keep the editor controls within reach when a phone keyboard covers the page.
function fitEditor() {
  const view = window.visualViewport;
  if (!view || !modal.open || !modal.classList.contains("compose")) return;
  modal.style.setProperty("--visible-height", view.height + "px");
  modal.style.setProperty("--visible-top", view.offsetTop + "px");
}
window.visualViewport?.addEventListener("resize", fitEditor);
window.visualViewport?.addEventListener("scroll", fitEditor);
function edit(e = null) {
  editing = e;
  uploadId = e?.image_id ?? null;
  selectedFile = null;
  const s = e?.source ?? {};
  const dest = e?.volume || book.volume || shelf.active;
  const title = e
    ? e.status === "draft"
      ? "Edit draft"
      : "Edit note"
    : "New note";
  const destination = e?.status === "draft" ? "Draft" : volumeOf(dest).title;
  sheet(
    title,
    `<form id="write-form">
     <div class="edithead">${btn("close", "X", "Cancel")}
       ${
         e || shelf.volumes.length === 1
           ? `<span>${esc(destination)}</span><input type="hidden" name="volume" value="${dest}">`
           : `<label class="destination"><select name="volume" aria-label="Book">${shelf.volumes.map((v) => `<option value="${v.volume}" ${v.volume === dest ? "selected" : ""}>${esc(v.title)}</option>`).join("")}</select></label>`
       }
       <button type="submit" class="done" title="Save note" aria-keyshortcuts="Meta+Enter Control+Enter">Done</button>
     </div>
     <textarea aria-label="Note text" name="body" maxlength="16000" autofocus placeholder="New note">${esc(e?.body || "")}</textarea>
     <div class="preview md" hidden></div>
     <div class="attachment" ${uploadId ? "" : "hidden"}>
       <span id="file-label">${uploadId ? "Image attached" : ""}</span>${btn("remove-image", "X", "Remove image", "icon", "", 16)}
     </div>
     <div class="edittools">
       <label class="icon upload" title="Attach image">${icon("ImagePlus", 21)}<input type="file" name="image" aria-label="Attach image" accept="image/jpeg,image/png,image/webp"></label>
       ${panelButton("topics", "Tags", "Topics", e?.topics?.length)}
       ${panelButton("source", "Quote", "Source", !!e?.source)}
       ${panelButton("options", "SlidersHorizontal", "Note options")}
       <div class="space"></div>
       ${btn("toggle-preview", "Eye", "Preview Markdown", "icon", "", 21)}
     </div>
     <div hidden class="edit-panel" id="panel-topics">
       <label>Topics<input name="topics" value="${esc((e?.topics ?? []).join(", "))}" placeholder="Reading, walks, ideas"></label>
     </div>
     <div hidden class="edit-panel" id="panel-options">
       <div class="pair">
       <label>Note type<select name="kind" ${e ? "disabled" : ""}>${opts(kinds, e?.kind)}</select></label>
       ${e ? `<label>Written by<select name="authorship">${opts(["user", "external", "agent"], e.authorship)}</select></label>` : ""}
       </div>
     </div>
     <div hidden class="edit-panel" id="panel-source">
       <div class="pair"><label>Source<select name="source_type">${opts(sourceTypes, s.type || "book")}</select></label><label>Author or creator<input name="creator" maxlength="300" value="${esc(s.creator)}"></label></div>
       <div class="pair"><label>Title<input name="title" maxlength="300" value="${esc(s.title)}"></label><label>Page or timestamp<input name="locator" maxlength="300" value="${esc(s.locator)}"></label></div>
       <label>Link<input type="url" name="url" maxlength="2048" value="${esc(s.url)}" placeholder="https://"></label>
       <label>Context<input name="context" maxlength="2000" value="${esc(s.context)}"></label>
     </div>
    </form>`,
    "compose",
  );
  fitEditor();
  const f = $("#write-form");
  f.oninput = () => {
    dirty = true;
    f.querySelector('[data-value="topics"]').classList.toggle(
      "has-value",
      !!f.elements.topics.value.trim(),
    );
    f.querySelector('[data-value="source"]').classList.toggle(
      "has-value",
      [...f.querySelectorAll("#panel-source input")].some((i) =>
        i.value.trim(),
      ),
    );
  };
  f.onkeydown = (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      f.requestSubmit(f.querySelector(".done"));
    }
  };
  f.elements.url.oninvalid = () => editorPanel("source");
  f.elements.kind.onchange = () => {
    if (f.elements.kind.value === "quotation") editorPanel("source");
  };
  f.elements.image.onchange = () => {
    const file = f.elements.image.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      f.elements.image.value = "";
      showError(new Error("Choose a JPG, PNG or WebP under 5 MB."));
      return;
    }
    dirty = true;
    selectedFile = file;
    $("#file-label").textContent = file.name;
    $(".attachment").hidden = false;
  };
}
async function saveEntry(f) {
  // Done can also dismiss an untouched page. Don't record an empty revision.
  if (!dirty) return close(true);
  const data = new FormData(f);
  const body = data.get("body");
  if (!body.trim()) throw Error("Write something before saving.");
  const topics = [
    ...new Set(
      data
        .get("topics")
        .split(",")
        .map((s) => s.trim().replace(/^#/, ""))
        .filter(Boolean),
    ),
  ];
  const kind = editing?.kind ?? data.get("kind");
  const fields = Object.fromEntries(
    ["title", "creator", "locator", "url", "context"]
      .map((k) => [k, data.get(k).trim()])
      .filter(([, v]) => v),
  );
  const source = sourceForSave(
    editing?.source,
    data.get("source_type"),
    fields,
  );
  if (selectedFile) {
    const res = await fetch("/api/image", {
      method: "POST",
      headers: {
        "Content-Type": selectedFile.type,
        "X-Commonplacing": "reader",
      },
      body: selectedFile,
    });
    const out = await res.json();
    if (!out.ok) throw Error(out.message || "Could not upload this image.");
    uploadId = out.image_id;
    selectedFile = null;
  }
  const args = {
    body,
    topics,
    authorship:
      data.get("authorship") ?? (kind === "quotation" ? "external" : "user"),
  };
  const result = editing
    ? await write("revise", {
        entry_id: editing.entry_id,
        expected_revision: editing.revision,
        ...args,
        source,
        image_id: uploadId,
      })
    : await write("save", {
        volume: Number(data.get("volume")),
        entry: {
          kind,
          ...args,
          ...(source ? { source } : {}),
          ...(uploadId ? { image_id: uploadId } : {}),
        },
      });
  close(true);
  const e = result.entry;
  if (e.status === "draft") {
    await refresh();
    await inbox("draft");
    toast("Draft updated");
    return;
  }
  await refresh(e.volume, e.page);
  if (e.volume !== Number(data.get("volume")) && !editing)
    toast("Saved to volume " + roman(e.volume));
}
function pageMenu(e, anchor) {
  editing = e;
  const topics = e.topics
    .map(
      (t) =>
        `<button data-do="topic" data-topic="${esc(t)}">#${esc(t)}</button>`,
    )
    .join("");
  popover(
    "Page " + e.page,
    `
   ${e.sample ? "" : btn("edit-detail", "Pencil", "Edit note", "menuitem")}
   ${btn("bookmark", "Bookmark", e.bookmarked ? "Remove bookmark" : "Bookmark", "menuitem")}
   ${topics ? `<div class="tags">${topics}</div>` : ""}
   ${
     e.sample
       ? ""
       : `<hr>${btn("copy-page", "Copy", "Copy page link", "menuitem")}
    ${btn("note-info", "Link2", "Links & history", "menuitem")}
    <hr>${btn("remove", "Trash2", "Move to trash", "menuitem danger")}`
   }`,
    anchor,
  );
}
async function details(e, history = false) {
  const did = dialogId;
  const data = await api("read", {
      entry_id: e.entry_id,
      include_history: true,
    }),
    x = data.entry;
  const links = await Promise.all(
    data.relationships.map(async (r) => {
      const other = (
        await api("read", {
          entry_id: r.to_entry === x.entry_id ? r.from_entry : r.to_entry,
        })
      ).entry;
      return `<div class="linked"><small>${esc(r.kind.replaceAll("_", " "))} ${esc(r.note ?? "")}</small>${listItem(other)}${btn("unlink", "X", "Remove link", "icon", `data-link="${r.id}"`, 15)}</div>`;
    }),
  );
  if (did !== dialogId) return;
  editing = x;
  sheet(
    history ? "Revision history" : "Page " + x.page,
    history
      ? `<div class="versions">${data.history
          .reverse()
          .map(
            (r) =>
              `<section><small>Revision ${r.revision} · ${when(r.revision_at)} · ${esc(r.authorship)}</small><div class="md">${markdown(r.body)}</div>${sourceLine(r.source)}${r.image_id ? `<img class="history-photo" src="/images/${r.image_id}" alt="Attached image">` : ""}</section>`,
          )
          .join(
            "",
          )}${data.history_truncated ? "Showing the most recent 100 revisions." : ""}</div>`
      : `<p class="muted">${cap(e.kind)} · ${esc(x.authorship)} · ${when(x.created_at)}</p>
  ${btn("history", "History", "Revision history (" + x.revision + ")", "menuitem")}
  ${btn("connect", "Link2", "Link to another page", "menuitem")}${links.join("")}`,
  );
}
async function inbox(status, offset = 0) {
  const did = dialogId;
  const drafts = status === "draft";
  const result = await api("search", { status, offset, limit: 10 });
  if (did !== dialogId) return;
  rows = result.entries;
  sheet(
    drafts ? "Drafts" : "Trash",
    `<div class="inbox">${
      rows
        .map(
          (
            r,
            i,
          ) => `<section data-index="${i}"><small>${cap(r.kind)} · ${when(r.created_at)} ${r.volume ? " · Vol. " + roman(r.volume) + ", p. " + r.page : ""}</small><div class="md">${markdown(r.body)}</div>${sourceLine(r.source)}
 <div class="bar">${drafts ? btn("discard", "Trash2", "Discard", "icon danger") + btn("edit-draft", null, "Edit", "quiet") + btn("commit", null, "Save to book", "primary") : btn("restore", "RotateCcw", "Restore", "quiet")}</div></section>`,
        )
        .join("") ||
      `<p>${drafts ? "No drafts to review." : "No pages in the trash."}</p>`
    }
 ${drafts && rows.length ? `<p class="muted">Saves to ${esc(volumeOf(shelf.active).title)}, volume ${roman(shelf.active)}.</p>` : ""}
 <div class="bar">${offset ? btn("inbox-page", "ChevronLeft", "Previous", "quiet", `data-status="${status}" data-offset="${offset - 10}"`) : ""}
 ${result.next_offset !== null ? btn("inbox-page", "ChevronRight", "More", "quiet", `data-status="${status}" data-offset="${result.next_offset}"`) : ""}</div></div>`,
  );
}
let searchTimer, linkSource;
function search(link = false) {
  linkSource = link ? editing : null;
  sheet(
    link ? "Link to another page" : "Search",
    `<div class="search-row"><label class="searchbox">${icon("Search")}<input type="search" id="query" autocomplete="off" aria-label="Search notes" placeholder="Search notes" autofocus></label>
 ${btn("filters", "ListFilter", "Filters", "icon", 'aria-controls="filters" aria-expanded="false"')}</div>
 <div class="pair filters" id="filters" hidden><select aria-label="Filter by book" id="volume"><option value="">All my books</option>${shelf.volumes.map((v) => `<option value="${v.volume}">${roman(v.volume)} · ${esc(v.title)}</option>`).join("")}${!link ? '<option value="0">Sample book</option>' : ""}</select>
 <select id="kind" aria-label="Filter by kind"><option value="">All kinds</option>${opts(kinds)}</select></div>
 <div class="results" id="matches" aria-live="polite"></div>`,
  );
  if (!link && book.volume === 0) {
    $("#volume").value = "0";
    $("#query").placeholder = "Search sample book";
  }
  $("#query").oninput = () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if ($("#query")) find().catch(showError);
    }, 160);
  };
  $("#kind").onchange = $("#volume").onchange = () => {
    $("#query").placeholder =
      $("#volume").value === "0" ? "Search sample book" : "Search notes";
    $('[data-do="filters"]').classList.toggle(
      "has-value",
      !!($("#kind").value || $("#volume").value),
    );
    find().catch(showError);
  };
  return find();
}
async function find(offset = 0) {
  const seq = ++searchSeq,
    did = dialogId,
    query = $("#query").value,
    vol = $("#volume").value,
    k = $("#kind").value;
  const res =
    vol === "0"
      ? {
          entries: sample.filter(
            (e) =>
              (!k || k === e.kind) &&
              [e.body, ...e.topics]
                .join(" ")
                .toLowerCase()
                .includes(query.toLowerCase()),
          ),
          next_offset: null,
        }
      : await api("search", {
          query,
          offset,
          ...(vol ? { volume: Number(vol) } : {}),
          ...(k ? { kind: k } : {}),
        });
  if (seq !== searchSeq || dialogId !== did) return;
  rows = res.entries.filter((e) => e.entry_id !== linkSource?.entry_id);
  searchOffset = res.next_offset;
  $("#matches").innerHTML =
    (rows.map((e) => listItem(e, linkSource ? "add-link" : "jump")).join("") ||
      "<p>No matching pages.</p>") +
    `<div class="bar">${offset ? btn("more-search", "ChevronLeft", "Previous", "quiet", `data-offset="${offset - 10}"`) : ""}${searchOffset != null ? btn("more-search", "ChevronRight", "More", "quiet", `data-offset="${searchOffset}"`) : ""}</div>`;
}
function more(anchor) {
  popover(
    "More options",
    `
  ${btn("shelf", "LibraryBig", "Bookshelf", "menuitem")}
  ${btn("appearance", "Settings2", "Appearance", "menuitem")}
  <hr>
  <button class="menuitem connector-link" data-do="guide">${icon("Plug")}<span>MCP connector<small>ChatGPT, Claude, Gemini</small></span></button>
  ${btn("drafts", "Inbox", "Drafts" + (shelf.drafts ? " · " + shelf.drafts : ""), "menuitem")}
  <hr>
  ${btn("export", "Download", "Export books", "menuitem")}
  ${shelf.trashed ? btn("trash-list", "Trash2", "Trash", "menuitem") : ""}
  ${mode === "oauth" ? btn("logout", "LogOut", "Sign out", "menuitem") : ""}`,
    anchor,
  );
}
function guide() {
  const { description, clients, endpoint } = connectorInfo(
    mode,
    location.origin,
  );
  const external = (url, label) =>
    `<a href="${esc(url)}" rel="noopener noreferrer" target="_blank">${esc(label)} ${icon("ArrowUpRight", 14)}</a>`;
  sheet(
    "MCP connector",
    `<p class="muted">${esc(description)}</p>
    ${endpoint ? `<div class="endpoint"><code>${esc(endpoint)}</code>${btn("copy-server", "Copy", "Copy server URL")}</div>` : ""}
    ${clients
      .map(
        (
          { name, steps, help, setup },
          i,
        ) => `<details name="client" ${i === 0 ? "open" : ""}>
      <summary>${esc(name)}${icon("ChevronDown", 17)}</summary>
      ${setup ? `<p>${external(setup, "Set up a separate server")} first. It has its own books and MCP URL.</p>` : ""}
      <p>${esc(steps)} ${help ? external(help, name + " help") : ""}</p>
    </details>`,
      )
      .join("")}`,
    "connector small",
  );
}
async function exportBook(format) {
  let offset = 0,
    out,
    md = [],
    snapshot;
  do {
    const r = await api("export_book", {
      offset,
      ...(snapshot === undefined ? {} : { book_revision: snapshot }),
    });
    snapshot = r.book_revision;
    if (!out) out = r.manifest;
    else
      for (const k of [
        "entries",
        "revisions",
        "sources",
        "relationships",
        "attachments",
      ])
        out[k].push(...r.manifest[k]);
    md.push(r.markdown);
    offset = r.next_offset;
  } while (offset != null);
  for (const [field, id] of [
    ["sources", "source_id"],
    ["relationships", "id"],
  ])
    out[field] = [...new Map(out[field].map((r) => [r[id], r])).values()];
  out.attachments = [...new Set(out.attachments)];
  const files = {
    "Commonplacing.md": md.join("\n\n"),
    "Commonplacing.json": JSON.stringify(out, null, 2),
  };
  const a = document.createElement("a");
  let file;
  if (format === "zip") {
    const { zipSync, strToU8 } = await import("fflate");
    const data = Object.fromEntries(
      Object.entries(files).map(([name, text]) => [name, strToU8(text)]),
    );
    for (const id of out.attachments) {
      const res = await fetch("/images/" + id);
      if (!res.ok)
        throw Error("Image missing. The archive couldn’t be completed.");
      data["images/" + id] = new Uint8Array(await res.arrayBuffer());
    }
    file = new Blob([zipSync(data, { level: 0 })], { type: "application/zip" });
  } else
    file = new Blob([files["Commonplacing." + format]], {
      type: format === "md" ? "text/markdown" : "application/json",
    });
  a.href = URL.createObjectURL(file);
  a.download = "Commonplacing." + format;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 15000);
  close(true);
  toast("Export prepared");
}
function exportOptions() {
  sheet(
    "Export my books",
    `<p>All saved pages, excluding drafts, trash and the sample. The archive includes images, sources, links and revision history.</p>
 ${btn("zip", "Download", "Complete archive (.zip)", "menuitem")}
 ${btn("md", "FileText", "Markdown (.md)", "menuitem")}${btn("json", "History", "Structured records (.json)", "menuitem")}`,
  );
}
async function action(b) {
  const a = b.dataset.do,
    val = b.dataset.value,
    vol = Number(b.dataset.vol);
  const current = pages.find(
    (e) => e && e.entry_id === b.closest(".leaf")?.dataset.id,
  );
  const r = rows[Number(b.closest("[data-index]")?.dataset.index)];
  switch (a) {
    case "close":
      return close();
    case "more":
      return more(b);
    case "copy-server": {
      const { endpoint } = connectorInfo(mode, location.origin);
      if (!endpoint) return;
      await navigator.clipboard.writeText(endpoint);
      b.innerHTML = icon("Check");
      b.title = "Copied";
      return;
    }
    case "filters": {
      const filters = $("#filters");
      filters.hidden = !filters.hidden;
      b.setAttribute("aria-expanded", !filters.hidden);
      return;
    }
    case "guide":
      return guide();
    case "index":
      return index();
    case "marks":
      return index(true);
    case "topic":
      return index(false, b.dataset.topic);
    case "shelf":
      return shelfView();
    case "open-book":
      close();
      return openBook(vol);
    case "customize":
      return volumeForm(false);
    case "create":
      return volumeForm(true);
    case "appearance":
      return appearance();
    case "day":
    case "night":
      dark = a === "night";
      prefs.set("dark", dark);
      style();
      return appearance();
    case "font":
      font = val;
      prefs.set("font", font);
      style();
      return appearance();
    case "smaller":
    case "larger":
      size = Math.min(
        1.5,
        Math.max(
          0.85,
          Math.round((size + (a === "larger" ? 0.1 : -0.1)) * 100) / 100,
        ),
      );
      prefs.set("size", size);
      style();
      return appearance();
    case "set-paper": {
      if (book.paper === val) return close();
      const selected = book,
        did = dialogId;
      if (book.volume)
        await write("edit_volume", { volume: book.volume, paper: val });
      else {
        prefs.set("paper", val);
        if (!shelf.volumes.some((v) => v.pages)) {
          await write("edit_volume", { volume: shelf.active, paper: val });
          volumeOf(shelf.active).paper = val;
        }
      }
      if (book === selected)
        app.querySelector(".leaves").classList.replace(selected.paper, val);
      selected.paper = val;
      if (did === dialogId) close();
      return;
    }
    case "next":
      return turn(1);
    case "back":
      return turn(-1);
    case "go":
      return sheet(
        "Go to page",
        `<form id="goto"><label>Page number<input type="number" min="1" max="${book.pages || 1}" name="page" value="${page}" required autofocus></label><button class="primary">Open page</button></form>`,
        "small",
      );
    case "jump":
      close();
      return openBook(vol, Number(b.dataset.page));
    case "enlarge":
      return sheet(
        "Page " + current.page,
        `<img class="full" src="/images/${current.image_id}" alt="Attached image">`,
        "wide",
      );
    case "new":
      return edit();
    case "edit-detail":
      return edit(editing);
    case "edit-draft":
      return edit(r);
    case "panel":
      return editorPanel(
        b.getAttribute("aria-expanded") === "true" ? null : val,
      );
    case "remove-image":
      $("#write-form").elements.image.value = "";
      $("#file-label").textContent = "";
      $(".attachment").hidden = true;
      selectedFile = null;
      uploadId = null;
      dirty = true;
      return;
    case "toggle-preview": {
      const t = $("#write-form textarea"),
        pane = $(".preview");
      const preview = !t.hidden;
      pane.innerHTML = preview ? markdown(t.value) : "";
      t.hidden = preview;
      pane.hidden = !preview;
      b.innerHTML = icon(preview ? "Pencil" : "Eye", 21);
      b.title = preview ? "Edit Markdown" : "Preview Markdown";
      b.setAttribute("aria-label", b.title);
      if (!preview) t.focus();
      return;
    }
    case "details":
      return pageMenu(current, b);
    case "note-info":
      return details(editing);
    case "history":
      return details(editing, true);
    case "search":
      return search();
    case "more-search":
      return find(Number(b.dataset.offset));
    case "copy-page":
      await navigator.clipboard.writeText(
        location.origin + "/#book/" + editing.volume + "/" + editing.page,
      );
      close();
      toast("Private page link copied");
      return;
    case "connect":
      return search(true);
    case "add-link":
      await write("link", {
        from_entry: linkSource.entry_id,
        to_entry: b.dataset.id,
        kind: "related",
      });
      toast("Pages linked");
      return details(linkSource);
    case "unlink":
      if (!confirm("Remove this link?")) return;
      await write("unlink", { relationship_id: b.dataset.link });
      return details(editing);
    case "bookmark": {
      const target = current ?? editing,
        state = !target.bookmarked;
      if (target.sample) prefs.set("sample-mark-" + (target.page - 1), state);
      else
        await write("bookmark", {
          entry_id: target.entry_id,
          bookmarked: state,
        });
      target.bookmarked = state;
      const item = items.find((e) => e.entry_id === target.entry_id);
      if (item) item.bookmarked = state;
      if (modal.contains(b)) close();
      const leaf = [...app.querySelectorAll(".leaf")].find(
        (el) => el.dataset.id === target.entry_id,
      );
      if (state) leaf?.insertAdjacentHTML("afterbegin", ribbon(target.page));
      else leaf?.querySelector(".ribbon")?.remove();
      toast(state ? "Bookmark added" : "Bookmark removed");
      return;
    }
    case "remove":
      if (!confirm("Move this page to the trash? You can restore it later."))
        return;
      await write("trash", {
        entry_id: editing.entry_id,
        expected_revision: editing.revision,
      });
      close(true);
      await refresh();
      toast("Moved to trash");
      return;
    case "restore":
      await write("restore", {
        entry_id: r.entry_id,
        expected_revision: r.revision,
      });
      close(true);
      await refresh(r.volume, r.page);
      toast("Page restored");
      return;
    case "drafts":
      return inbox("draft");
    case "trash-list":
      return inbox("trashed");
    case "inbox-page":
      return inbox(b.dataset.status, Number(b.dataset.offset));
    case "discard":
      if (!confirm("Discard this draft permanently from your inbox?")) return;
      await write("discard", {
        capture_id: r.capture_id,
        entry_id: r.entry_id,
      });
      await refresh();
      return inbox("draft");
    case "commit": {
      const x = await write("commit", {
        capture_id: r.capture_id,
        entries: [{ entry_id: r.entry_id, revision: r.revision }],
      });
      close(true);
      await refresh(x.entries[0].volume, x.entries[0].page);
      toast("Draft saved");
      return;
    }
    case "export":
      return exportOptions();
    case "zip":
    case "json":
    case "md":
      return exportBook(a);
    case "logout":
      await api("logout");
      location.reload();
      return;
    case "sync":
      close(true);
      shelf = await api("shelf");
      await openBook(shelf.active, volumeOf(shelf.active).pages, 0, true);
      toast("Books refreshed");
      return;
    case "retry":
      return boot();
  }
}
async function submit(f) {
  if (f.id === "write-form") return saveEntry(f);
  const data = new FormData(f);
  if (f.id === "goto") {
    close(true);
    return openBook(book.volume, Number(data.get("page")));
  }
  if (f.id === "book-form") {
    const create = f.dataset.create === "true";
    const payload = {
      title: data.get("title"),
      paper: data.get("paper"),
      cover: data.get("cover"),
      capacity: Number(data.get("capacity")),
    };
    const result = await write(
      create ? "create_volume" : "edit_volume",
      create
        ? payload
        : {
            ...payload,
            volume: book.volume,
            ...(data.has("set_active") ? { set_active: true } : {}),
          },
    );
    close(true);
    await refresh(result.volume.volume, create ? 1 : page);
    toast(create ? "New volume opened" : "Book updated");
  }
}
async function busy(b, fn) {
  if (b?.getAttribute("aria-busy") === "true") return;
  if (b) b.setAttribute("aria-busy", "true");
  if ($(".error")) $(".error").textContent = "";
  try {
    await fn();
  } catch (e) {
    showError(e);
  } finally {
    b?.removeAttribute("aria-busy");
  }
}
document.addEventListener("click", (event) => {
  const b = event.target.closest("[data-do]");
  if (b && !b.disabled) return busy(b, () => action(b));
  // Let readers select text, scroll, and follow links without entering edit mode.
  const body = event.target.closest(".writing .md");
  if (
    !body ||
    !book.volume ||
    modal.open ||
    event.target.closest("a, button, input") ||
    !getSelection()?.isCollapsed
  )
    return;
  const entry = pages.find(
    (e) => e?.entry_id === body.closest(".leaf").dataset.id,
  );
  if (entry) edit(entry);
});
modal.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  busy(form, async () => {
    form.inert = true;
    try {
      await submit(form);
    } finally {
      form.inert = false;
    }
  });
});
modal.addEventListener("cancel", (event) => {
  event.preventDefault();
  close();
});
modal.addEventListener("click", (e) => {
  if (e.target === modal && e.target === pressTarget) close();
});
let pressTarget;
document.addEventListener("pointerdown", (e) => {
  pressTarget = e.target;
});
window.addEventListener("beforeunload", (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = true;
  }
});
document.addEventListener("keydown", (e) => {
  if (!book || modal.open || e.altKey) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    search().catch(showError);
    return;
  }
  if (e.metaKey || e.ctrlKey) return;
  if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    turn(e.key === "ArrowRight" ? 1 : -1)?.catch(showError);
  }
  if (e.key === "n") edit();
  if (e.key === "/") {
    e.preventDefault();
    search().catch(showError);
  }
});
let start;
app.addEventListener(
  "touchstart",
  (e) => {
    start =
      e.touches.length === 1 && e.target.closest(".leaf") ? e.touches[0] : null;
  },
  { passive: true },
);
app.addEventListener(
  "touchend",
  (e) => {
    if (!start || window.getSelection().toString()) return;
    const dx = e.changedTouches[0].clientX - start.clientX,
      dy = e.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 2)
      turn(dx < 0 ? 1 : -1)?.catch(showError);
    start = null;
  },
  { passive: true },
);
single.addEventListener("change", () => {
  if (book) openBook(book.volume, focusPage).catch(showError);
});
let polling = false;
async function sync() {
  if (!shelf || !book || document.hidden || modal.open || polling) return;
  polling = true;
  try {
    const seq = turnSeq,
      next = await api("shelf");
    if (
      seq !== turnSeq ||
      modal.open ||
      next.book_revision === shelf.book_revision
    )
      return;
    const changed = next.volumes.some(
      (v) => v.pages > (volumeOf(v.volume)?.pages ?? 0),
    );
    const follow =
      changed &&
      (book.volume === 0 || (book.volume === shelf.active && followLatest));
    const before = shelf;
    shelf = next;
    try {
      await openBook(
        follow ? next.active : book.volume,
        follow ? volumeOf(next.active).pages : page,
        0,
        true,
      );
    } catch (e) {
      shelf = before;
      throw e;
    }
    if (changed) toast("New entry received");
  } catch (e) {
    if (e.status === 401) toast("Your session expired. Reload to sign in.");
  } finally {
    polling = false;
  }
}
window.addEventListener("hashchange", () => {
  const route = location.hash.match(/^#book\/(\d+)\/(\d+)$/);
  if (route && !modal.open) refresh(+route[1], +route[2]).catch(showError);
});
window.addEventListener("focus", sync);
document.addEventListener("visibilitychange", sync);
setInterval(sync, 30000);
async function boot() {
  style();
  try {
    mode = (await api("session")).mode;
    shelf = await api("shelf");
    const selected = prefs.get("volume", null);
    const empty =
      !shelf.volumes.some((v) => v.pages) && shelf.volumes.length === 1;
    const v =
      empty && selected == null
        ? 0
        : selected === 0 && !empty
          ? shelf.active
          : (selected ?? shelf.active);
    const route = location.hash.match(/^#book\/(\d+)\/(\d+)$/);
    if (route && volumeOf(+route[1])) await openBook(+route[1], +route[2]);
    else await openBook(v);
  } catch (error) {
    const unauth = error.status === 401;
    app.innerHTML = `<main class="lock"><h1><img src="/wordmark.svg" width="236" alt="Commonplacing"></h1><p>${esc(error.message)}</p>${unauth ? `<a class="primary" target="_top" href="${location.hostname.endsWith(".chatgpt.site") ? "/signin-with-chatgpt?return_to=%2F" : "/login"}">Sign in</a>` : btn("retry", "RefreshCw", "Try again", "primary")}</main>`;
  }
}
boot();
