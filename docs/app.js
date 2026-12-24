// Session Mate product page: runs the live previews with made-up tabs, and points the download buttons at the latest release.
"use strict";

const $ = (selector) => document.querySelector(selector);
function h(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

// ---------- Made-up sessions. The .example domain is reserved, so none of these sites exist. ----------

const COLOURS = { "tiles.example": "#b5532e", "hearthandoak.example": "#7a5a3c", "planner.example": "#3b6fb5", "lumenlighting.example": "#94690b", "citytrams.example": "#c43d4b", "stays.example": "#2f7d4f", "fado.example": "#6a4c93", "journal.example": "#41667c", "library.example": "#8a3f5f", "notes.example": "#8d6a10", "mail.example": "#33739a", "calendar.example": "#427a4e", "recipes.example": "#b5533c" };
const tab = (host, path, title, pinned = false) => ({ host, url: `https://${host}/${path}`, title, pinned });

const KITCHEN = [
  [
    tab("planner.example", "kitchen/layout", "Kitchen layout, version 3", true),
    tab("tiles.example", "zellige/sage", "Zellige wall tiles in sage"),
    tab("tiles.example", "guides/grout", "How to choose a grout colour"),
    tab("hearthandoak.example", "worktops/oak", "Solid oak worktops, cut to size"),
    tab("hearthandoak.example", "care", "Oiling and caring for oak worktops"),
    tab("lumenlighting.example", "pendants", "Pendant lights for kitchen islands"),
    tab("journal.example", "small-kitchens", "Twelve small kitchens that feel bigger"),
  ],
  [
    tab("planner.example", "kitchen/budget", "Kitchen budget"),
    tab("hearthandoak.example", "quote", "Request a worktop quote"),
    tab("tiles.example", "delivery", "Delivery times and samples"),
    tab("notes.example", "builder-questions", "Questions for the builder"),
  ],
];
const LISBON = [[
  tab("stays.example", "lisbon/alfama", "Two-bedroom flat in Alfama, Lisbon"),
  tab("citytrams.example", "lisbon/28", "Tram 28 route and stops"),
  tab("fado.example", "tonight", "Fado houses open tonight"),
  tab("recipes.example", "custard-tarts", "Where to find the best custard tarts"),
  tab("journal.example", "lisbon-tiles", "Lisbon's tile museum, room by room"),
  tab("notes.example", "packing", "Packing list"),
]];
const READING = [[
  tab("library.example", "memory/working", "Working memory and attention: a review"),
  tab("library.example", "memory/sleep", "Sleep and long-term memory"),
  tab("journal.example", "note-taking", "Does handwriting help you remember?"),
  tab("notes.example", "chapter-2", "Chapter 2 outline"),
]];
const MORNING = [[
  tab("mail.example", "inbox", "Inbox", true),
  tab("calendar.example", "week", "This week", true),
  tab("notes.example", "today", "Today"),
]];

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
function daysAgo(days, hours, minutes) {
  const date = new Date(Date.now() - days * DAY);
  return date.setHours(hours, minutes, 0, 0);
}
const SESSIONS = [
  { id: "kitchen", name: "Kitchen renovation", savedAt: daysAgo(1, 18, 24), windows: KITCHEN },
  { id: "lisbon", name: "Lisbon in March", savedAt: daysAgo(3, 20, 5), windows: LISBON },
  { id: "reading", name: "Thesis reading", savedAt: daysAgo(6, 14, 40), windows: READING },
  { id: "change", auto: "Tabs changed", savedAt: Date.now() - 4 * MINUTE, windows: [...LISBON, ...MORNING] },
  { id: "exit", auto: "Previous session", savedAt: daysAgo(1, 22, 47), windows: [...KITCHEN, ...MORNING] },
  { id: "timer", auto: "Timed save", savedAt: daysAgo(1, 17, 52), windows: [KITCHEN[0]] },
];

// ---------- The same wording as the app (extension/lib/format.js) ----------

const time = (ms) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const date = (ms, year) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year && { year: "numeric" }) });
const fullDate = (ms) => `${date(ms, true)}, ${time(ms)}`;
function when(ms) {
  const day = new Date(ms).toDateString();
  if (day === new Date().toDateString()) return `Today, ${time(ms)}`;
  if (day === new Date(Date.now() - DAY).toDateString()) return `Yesterday, ${time(ms)}`;
  return `${date(ms)}, ${time(ms)}`;
}
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const tabsIn = (session) => session.windows.reduce((sum, tabs) => sum + tabs.length, 0);
const counts = (session) => `${plural(session.windows.length, "window")}, ${plural(tabsIn(session), "tab")}`;
const title = (session) => (session.auto ? when(session.savedAt) : session.name);

const tabMatches = (item, query) => `${item.title}\n${item.url}`.toLowerCase().includes(query);
const sessionMatches = (session, query) =>
  !query || (session.name ?? "").toLowerCase().includes(query) || session.windows.flat().some((item) => tabMatches(item, query));

function siteIcon(host) {
  const icon = h("span", { className: "site", ariaHidden: "true" }, host[0].toUpperCase());
  icon.style.background = COLOURS[host];
  return icon;
}
const row = (item) =>
  h("div", { className: "row" }, siteIcon(item.host), h("span", { className: "cut" }, item.title),
    h("span", { className: "cut host" }, item.pinned ? `Pinned · ${item.host}` : item.host));

// ---------- Main preview ----------

const app = { selected: "kitchen", query: "", ownPace: true, restoring: null, second: 0 };

function drawApp() {
  const query = app.query.trim().toLowerCase();
  const group = (label, auto) => {
    const list = SESSIONS.filter((s) => Boolean(s.auto) === auto && sessionMatches(s, query));
    return [
      h("div", { className: "group" }, label, h("span", {}, String(list.length))),
      ...(list.length
        ? list.map((s) => {
            const button = h("button", { type: "button", className: "item", onclick: () => select(s.id) },
              h("span", {}, title(s)), h("span", {}, auto ? `${s.auto} · ${plural(tabsIn(s), "tab")}` : counts(s)));
            if (s.id === app.selected) button.setAttribute("aria-current", "true");
            return button;
          })
        : [h("div", { className: "none" }, "No matches")]),
    ];
  };
  const focused = $("#app-nav").contains(document.activeElement);
  $("#app-nav").replaceChildren(...group("Saved", false), ...group("Automatic", true));
  if (focused) $("#app-nav [aria-current]")?.focus({ preventScroll: true });

  const session = SESSIONS.find((s) => s.id === app.selected);
  // As in the app: if only the session's name matches, all of its tabs are shown.
  const showAll = !query || !session.windows.flat().some((item) => tabMatches(item, query));
  $("#app-main").replaceChildren(
    h("div", { className: "app-head" },
      h("div", {}, h("b", { className: "cut" }, title(session)),
        h("div", { className: "soft cut" }, `${session.auto ?? `Saved ${fullDate(session.savedAt)}`} · ${counts(session)}`)),
      h("div", { className: "app-actions" },
        h("button", { type: "button", className: "act", onclick: () => { takeOver(); restore(); } }, "Restore"),
        ...[session.auto ? "Keep" : "Rename", "Export", "Delete"].map((label) => h("span", { className: "act", ariaHidden: "true" }, label)))),
    ...session.windows.flatMap((tabs, i) => {
      const shown = showAll ? tabs : tabs.filter((item) => tabMatches(item, query));
      if (!shown.length) return [];
      return [
        h("div", { className: "win-head" }, `Window ${i + 1}`, h("span", { className: "soft" }, plural(shown.length, "tab"))),
        h("div", { className: "rows" }, shown.map(row)),
      ];
    }),
  );
}

function takeOver() {
  app.ownPace = false;
}
function select(id) {
  takeOver();
  app.selected = id;
  drawApp();
}

let toastTimer;
function restore() {
  const total = tabsIn(SESSIONS.find((s) => s.id === app.selected));
  const toast = $("#app-toast");
  const bar = h("i");
  toast.replaceChildren(h("span", {}, `Restoring ${plural(total, "tab")}…`), bar);
  toast.classList.add("on");
  requestAnimationFrame(() => requestAnimationFrame(() => bar.style.setProperty("--part", 1)));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.replaceChildren(h("span", {}, `Restored ${plural(total, "tab")}.`));
    toastTimer = setTimeout(() => toast.classList.remove("on"), 2500);
  }, 1000);
}

// A quiet 48-second tour, until the visitor selects something.
function tourApp(second) {
  if (!app.ownPace) return;
  const step = second % 48;
  const show = { 0: "kitchen", 16: "lisbon", 32: "exit" }[step];
  if (show && show !== app.selected) {
    app.selected = show;
    drawApp();
  }
  if (step === 8 || step === 40) restore();
}

// ---------- Recover ----------

const LOST = LISBON[0];
const recover = {};

function buildRecover() {
  recover.rows = LOST.map(row);
  recover.heading = h("div", { className: "bar" });
  recover.window = h("div", { className: "browser" }, recover.heading, recover.rows, h("div", { className: "shut state" }, "Firefox closed"));
  recover.chip = h("span", { className: "chip" }, "Restore");
  recover.entries = [0, 1].map((i) => {
    const text = h("div", {}, h("span"), h("span"));
    return h("div", { className: "item" }, text, i === 0 && recover.chip);
  });
  $("#recover-stage").replaceChildren(recover.window, h("div", { className: "autos" }, h("div", { className: "group" }, "Automatic"), recover.entries));
}

function drawRecover(second) {
  const step = second % 24;
  const closed = step >= 7 && step < 10;
  const lost = step >= 7 && step < 15;
  const listed = step >= 10;
  recover.window.classList.toggle("closed", closed);
  recover.rows.forEach((element, i) => element.classList.toggle("away", step >= 10 && step < 15 + Math.floor(i / 2)));
  recover.heading.textContent = lost ? "New tab" : `Lisbon in March, ${plural(LOST.length, "tab")}`;
  const now = Date.now();
  const entries = listed
    ? [[when(now - 2 * MINUTE), `Previous session · ${plural(LOST.length, "tab")}`], [when(now - 9 * MINUTE), "Tabs changed · 4 tabs"]]
    : [[when(now - 2 * MINUTE), `Tabs changed · ${plural(LOST.length, "tab")}`], [when(now - 9 * MINUTE), "Tabs changed · 4 tabs"]];
  recover.entries.forEach((element, i) => {
    element.querySelectorAll("span:not(.chip)").forEach((span, j) => (span.textContent = entries[i][j]));
  });
  recover.entries[0].classList.toggle("new", listed);
  recover.chip.classList.toggle("press", step === 14);
}

// ---------- Search ----------

const QUERIES = ["tile", "oak", "memory"];
const find = { ownPace: true };

function drawFind(text) {
  const query = text.trim().toLowerCase();
  const saved = SESSIONS.filter((s) => !s.auto && sessionMatches(s, query));
  const matches = saved.flatMap((s) => s.windows.flat()).filter((item) => !query || tabMatches(item, query));
  const heading = (label, count) => h("div", { className: "group" }, label, h("span", {}, String(count)));
  $("#find-results").replaceChildren(
    heading("Sessions", saved.length),
    ...(saved.length
      ? saved.map((s) => h("div", { className: "hit" }, h("span", { className: "cut" }, s.name), h("span", { className: "soft" }, plural(tabsIn(s), "tab"))))
      : [h("div", { className: "hit soft" }, "No matches")]),
    heading("Tabs", matches.length),
    ...matches.slice(0, saved.length > 2 ? 3 : 4).map(row),
  );
}

// Each search is typed letter by letter, then left on screen.
function tourFind(second) {
  if (!find.ownPace) return;
  const step = second % 10;
  const word = QUERIES[Math.floor(second / 10) % QUERIES.length];
  if (step > word.length) return;
  $("#find-input").value = word.slice(0, step);
  drawFind(word.slice(0, step));
}

// ---------- Export: the same columns and layout as extension/lib/exporters.js ----------

const EXPORTS = {
  "Spreadsheet": (s) => {
    const rows = s.windows.flatMap((tabs, w) => tabs.map((item, t) => [w + 1, t + 1, item.title, item.url]));
    const cells = (tag, values) => h("tr", {}, values.map((value, i) => h(tag, { className: ["n", "t", "", ""][i] }, String(value))));
    return h("table", {}, h("thead", {}, cells("th", ["Window", "Tab", "Title", "Address"])), h("tbody", {}, rows.map((values) => cells("td", values))));
  },
  "Web page": (s) =>
    h("div", { className: "page" }, h("b", {}, s.name), h("div", { className: "soft" }, `${fullDate(s.savedAt)}, ${counts(s)}`),
      h("ol", {}, s.windows[0].map((item) => h("li", { className: "cut" }, h("u", {}, item.title))))),
  "Plain text": (s) =>
    h("pre", {}, `${s.name}\n${fullDate(s.savedAt)} - ${counts(s)}\n\nWindow 1\n\n${s.windows[0].map((item) => `${item.title}\n${item.url}`).join("\n\n")}`),
};
const exporting = { ownPace: true };

function drawExport(format) {
  $("#sheet").replaceChildren(EXPORTS[format](SESSIONS[1]));
  for (const button of $("#formats").children) button.setAttribute("aria-pressed", String(button.textContent === format));
}
function buildExport() {
  $("#formats").replaceChildren(...Object.keys(EXPORTS).map((format) =>
    h("button", { type: "button", onclick: () => { exporting.ownPace = false; drawExport(format); } }, format)));
}
function tourExport(second) {
  const formats = Object.keys(EXPORTS);
  if (exporting.ownPace && second % 8 === 0) drawExport(formats[(second / 8) % formats.length]);
}

// ---------- Tab count ----------

const STRIP = [MORNING[0][2], KITCHEN[0][1], LISBON[0][3], KITCHEN[1][0], LISBON[0][0], KITCHEN[0][5]];
const HIDDEN_TABS = 18; // The rest are scrolled out of sight.
const counter = { open: 4 };

function buildCount() {
  counter.tabs = STRIP.map((item) => h("div", { className: "t" }, siteIcon(item.host), h("span", { className: "cut" }, item.title)));
  counter.badge = h("b");
  $("#count-stage").replaceChildren(
    h("div", { className: "strip" }, counter.tabs),
    h("div", { className: "tools" }, h("div", { className: "address cut" }, STRIP[0].host),
      h("div", { className: "tool" }, h("img", { src: "icon.svg", alt: "" }), counter.badge)));
}
function drawCount(second) {
  // Tabs open and close one at a time, so the number always changes by one.
  if (second && second % 2 === 0) {
    const grow = counter.open <= 2 || (counter.open < STRIP.length && Math.random() < 0.5);
    counter.open += grow ? 1 : -1;
  }
  counter.tabs.forEach((element, i) => element.classList.toggle("away", i >= counter.open));
  counter.badge.textContent = String(HIDDEN_TABS + counter.open);
}

// ---------- Downloads ----------

const REPO = "TariqMK/Session-Mate";
const ASSET = /-firefox\.xpi$/i; // The signed file. The unsigned test file ends in .zip and is never offered.

async function wireDownloads() {
  const ua = navigator.userAgent;
  const onPhone = /android|iphone|ipad|ipod|mobile/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const inFirefox = /firefox\//i.test(ua) && !/seamonkey/i.test(ua) && !onPhone;
  const buttons = [$("#hero-download"), $("#card-download")];
  if (inFirefox) {
    for (const button of buttons) button.textContent = "Add to Firefox";
    $("#download").classList.add("detected");
  }
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } });
    if (!response.ok) return;
    const release = await response.json();
    const asset = release.assets?.find(({ name }) => ASSET.test(name));
    if (!asset) return;
    // Other browsers cannot use the file, so they go to the release page instead.
    if (inFirefox) for (const button of buttons) button.href = asset.browser_download_url;
    $("#dl-version").textContent = `${release.tag_name} · ${date(Date.parse(release.published_at), true)} · ${Math.max(1, Math.round(asset.size / 1024))} KB`;
    $("#hero-meta").textContent = `${release.tag_name} · Free · Works offline · No tracking`;
  } catch {
    // Offline, too many requests or no release yet: the buttons already lead to the Releases page.
  }
}

// ---------- Start ----------

buildRecover();
buildExport();
buildCount();
drawApp();
drawRecover(0);
drawFind("tile");
$("#find-input").value = "tile";
drawExport("Spreadsheet");
drawCount(0);
wireDownloads();

$("#app-search").addEventListener("input", (event) => {
  takeOver();
  app.query = event.target.value;
  const query = app.query.trim().toLowerCase();
  const first = SESSIONS.find((s) => sessionMatches(s, query));
  if (first && !sessionMatches(SESSIONS.find((s) => s.id === app.selected), query)) app.selected = first.id;
  drawApp();
});
$("#find-input").addEventListener("focus", () => (find.ownPace = false));
$("#find-input").addEventListener("input", (event) => drawFind(event.target.value));

if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  let second = 0;
  setInterval(() => {
    if (document.hidden) return;
    second++;
    tourApp(second);
    drawRecover(second);
    // Starts with the first word complete, then moves on to the next.
    if (second > 6) tourFind(second + 3);
    tourExport(second);
    drawCount(second);
  }, 1000);
}
