// Full-page manager: shows open tabs, saved sessions, automatic saves and settings.
import { cleanSettings, countTabs, hostOf, newestFirst, parseBackup, restoreTarget, snapshot } from "./lib/sessions.js";
import { counts, fullDate, nameOf, plural, REASONS, when } from "./lib/format.js";
import { fileName, FORMATS } from "./lib/exporters.js";
import { getIndex, getSessions, getSettings } from "./lib/store.js";
import { $, applyTheme, h, restoreMessage, send, showVersion, siteIcon } from "./lib/ui.js";

const OWN_ORIGIN = browser.runtime.getURL("");
const main = $("#main");
const state = { index: {}, settings: cleanSettings(), query: "", matches: null, renderId: 0 };

// ---------- Messages ----------

function toast(message, { action, onAction, error = false, progress } = {}) {
  $("#toast").classList.toggle("error", error);
  $("#toast").replaceChildren(
    h("span", {}, message),
    progress ? h("progress", { max: progress.total, value: progress.done, "aria-label": message }) : "",
    action ? h("button", { type: "button", onclick: attempt(onAction) }, action) : "",
    progress ? "" : h("button", { type: "button", className: "plain", onclick: hideToast }, "Dismiss"),
  );
  $("#toast").hidden = false;
}
const hideToast = () => {
  $("#toast").hidden = true;
};

const attempt = (task) => async (...args) => {
  try {
    await task(...args);
  } catch (error) {
    console.error(error);
    toast(error.message, { error: true });
  }
};

function askName(title, value, button) {
  const dialog = $("#name-dialog");
  $("#name-title").textContent = title;
  $("#name-input").value = value;
  $("#name-ok").textContent = button;
  dialog.returnValue = "";
  dialog.showModal();
  $("#name-input").select();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "ok" ? $("#name-input").value.trim() : null), { once: true });
  });
}

// ---------- Navigation ----------

function route() {
  const [view, id] = location.hash.slice(1).split("=");
  return view === "settings" ? { view } : view === "session" && state.index[id] ? { view, id } : { view: "open" };
}
const go = (hash) => {
  if (location.hash === hash) render();
  else location.hash = hash;
};

const listed = (kind) =>
  Object.values(state.index)
    .filter((s) => s.kind === kind && (!state.matches || state.matches.has(s.id)))
    .sort(newestFirst);

function renderNav() {
  const { view, id } = route();
  const focused = document.activeElement?.dataset?.key;
  const item = (key, hash, title, meta, current) =>
    h("button", { type: "button", className: "item", "data-key": key, "aria-current": current ? "page" : undefined, onclick: () => go(hash) },
      h("span", { className: "truncate" }, title),
      meta && h("span", { className: "secondary truncate" }, meta));
  const group = (title, kind, empty) => {
    const sessions = listed(kind);
    return [
      h("h2", {}, title, h("span", {}, sessions.length.toLocaleString())),
      sessions.length
        ? h("ul", {}, sessions.map((s) => {
            const auto = kind === "auto";
            const meta = auto ? `${REASONS[s.reason]} · ${plural(s.tabs, "tab")}` : counts(s.windows, s.tabs);
            return h("li", {}, item(s.id, `#session=${s.id}`, auto ? when(s.savedAt) : nameOf(s), meta, s.id === id));
          }))
        : h("p", { className: "empty" }, state.matches ? "No matches" : empty),
    ];
  };
  const { scrollTop } = $("#nav");
  $("#nav").replaceChildren(
    item("open", "#open", "Open now", "", view === "open"),
    ...group("Saved", "saved", "Sessions you save stay here until you delete them"),
    ...group("Automatic", "auto", "Automatic saves appear here as you browse"),
  );
  $("#nav").scrollTop = scrollTop;
  if (focused) $(`#nav [data-key="${CSS.escape(focused)}"]`)?.focus();
  if (view === "settings") $("#settings-link").setAttribute("aria-current", "page");
  else $("#settings-link").removeAttribute("aria-current");
}

// ---------- Session and open-tab views ----------

const tabMatches = (tab) => `${tab.title}\n${tab.url}`.toLowerCase().includes(state.query);

function windowList(windows, icons, { onTab, windowAction, showAll }) {
  let shown = 0;
  const sections = windows.map((win, w) => {
    const rows = win.tabs.map((tab, t) => ({ tab, t })).filter(({ tab }) => showAll || !state.query || tabMatches(tab));
    if (!rows.length) return null;
    shown += rows.length;
    return h("section", { className: "window" },
      h("div", { className: "window-head" },
        h("h3", {}, `Window ${w + 1}`, h("span", { className: "secondary" }, plural(rows.length, "tab"))),
        windowAction && windows.length > 1 && windowAction(w)),
      h("ul", { className: "tabs" }, rows.map(({ tab, t }) => {
        const host = hostOf(tab.url);
        return h("li", {},
          h("button", { type: "button", className: "tab", title: tab.url, onclick: attempt(() => onTab(tab, w, t)) },
            siteIcon(Object.hasOwn(icons, host) ? icons[host] : "", host || tab.url),
            h("span", { className: "truncate" }, tab.title),
            h("span", { className: "host secondary truncate" }, tab.pinned ? `Pinned · ${host}` : host || tab.url)));
      })));
  });
  if (!shown) return [h("p", { className: "blank" }, state.query ? "No tabs match your search" : "No tabs are open")];
  return sections.filter(Boolean);
}

function download(session, format) {
  const { make, type } = FORMATS[format];
  saveFile(make([session]), type, fileName(nameOf(session), format));
}

function saveFile(content, type, name) {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const exportMenu = (getSession) =>
  h("details", { className: "menu" },
    h("summary", { className: "button" }, "Export"),
    h("ul", {}, Object.entries(FORMATS).map(([format, { label }]) =>
      h("li", {}, h("button", {
        type: "button",
        onclick: attempt((event) => {
          event.target.closest("details").open = false;
          download(getSession(), format);
        }),
      }, label)))));

const header = (title, meta, ...buttons) =>
  h("div", { className: "head" },
    h("div", {}, h("h2", {}, title), h("p", { className: "secondary" }, meta)),
    h("div", { className: "actions" }, buttons));

async function openView() {
  const tabs = await browser.tabs.query({ windowType: "normal" });
  const { windows, icons } = snapshot(tabs, OWN_ORIGIN);
  // The same order as snapshot(), so a clicked row leads back to its real tab.
  const live = new Map();
  for (const tab of [...tabs].sort((a, b) => a.windowId - b.windowId || a.index - b.index)) {
    if (!tab.url || tab.url.startsWith(OWN_ORIGIN)) continue;
    if (!live.has(tab.windowId)) live.set(tab.windowId, []);
    live.get(tab.windowId).push(tab);
  }
  const ids = [...live.values()];
  const session = { name: "Open tabs", savedAt: Date.now(), createdAt: Date.now(), kind: "saved", reason: "manual", windows, icons };
  return [
    header("Open now", counts(windows.length, countTabs(windows)),
      h("button", { type: "button", className: "primary", onclick: attempt(saveOpen) }, "Save session"),
      exportMenu(() => ({ ...session, id: crypto.randomUUID() }))),
    ...windowList(windows, icons, {
      onTab: async (_tab, w, t) => {
        await browser.tabs.update(ids[w][t].id, { active: true });
        await browser.windows.update(ids[w][t].windowId, { focused: true });
      },
    }),
  ];
}

async function saveOpen() {
  const name = await askName("Save session", fullDate(Date.now()), "Save");
  if (name === null) return;
  const saved = await send("save", { name });
  go(`#session=${saved.id}`);
  toast(`Saved ${plural(saved.tabs, "tab")}.`);
}

async function restore(id, window, tabs) {
  toast(`Restoring ${plural(tabs, "tab")}…`, { action: "Cancel", onAction: () => send("cancelRestore"), progress: { done: 0, total: tabs } });
  toast(restoreMessage(await send("restore", { id, window })));
}

async function sessionView(id) {
  const [session] = await getSessions([id]);
  if (!session) return [h("p", { className: "blank" }, "This session no longer exists")];
  const auto = session.kind === "auto";
  const tabs = countTabs(session.windows);
  // If only the session's name matches the search, show all of its tabs.
  const showAll = !session.windows.some((w) => w.tabs.some(tabMatches));
  const rename = async () => {
    const name = await askName(auto ? "Keep session" : "Rename session", nameOf(session), auto ? "Keep" : "Rename");
    if (name === null) return;
    await send("rename", { id, name });
    toast(auto ? "Moved to Saved. It is no longer removed automatically." : "Renamed.");
  };
  return [
    header(auto ? when(session.savedAt) : nameOf(session),
      `${auto ? REASONS[session.reason] : `Saved ${fullDate(session.savedAt)}`} · ${counts(session.windows.length, tabs)}`,
      h("button", { type: "button", className: "primary", onclick: attempt(() => restore(id, undefined, tabs)) }, "Restore"),
      h("button", { type: "button", onclick: attempt(rename) }, auto ? "Keep" : "Rename"),
      exportMenu(() => session),
      h("button", { type: "button", onclick: attempt(() => remove([id], `Deleted "${auto ? when(session.savedAt) : nameOf(session)}".`)) }, "Delete")),
    ...windowList(session.windows, session.icons, {
      showAll,
      windowAction: (w) => h("button", { type: "button", className: "plain", onclick: attempt(() => restore(id, w, session.windows[w].tabs.length)) }, "Restore window"),
      onTab: async (tab) => {
        const target = restoreTarget(tab.url);
        if (!target) throw new Error(`Firefox does not let extensions open this address: ${tab.url}`);
        await browser.tabs.create({ active: false, ...(target.url && { url: target.url }) });
        toast(`Opened "${tab.title}" in a new tab.`);
      },
    }),
  ];
}

async function remove(ids, message) {
  const deleted = await send("delete", { ids });
  toast(message, {
    action: "Undo",
    onAction: async () => {
      await send("add", { sessions: deleted });
      toast(deleted.length === 1 ? "Session put back." : `${plural(deleted.length, "session")} put back.`);
    },
  });
}

// ---------- Settings ----------

function settingsView() {
  const s = state.settings;
  const set = attempt(async (patch) => {
    state.settings = await send("settings", { patch });
    applyTheme(state.settings.theme);
  });
  const check = (key, label, help) =>
    h("label", { className: "option" },
      h("input", { type: "checkbox", id: key, checked: s[key], onchange: (e) => set({ [key]: e.target.checked }) }),
      h("span", {}, label),
      help && h("p", {}, help));
  const number = (key, label, max) =>
    h("input", {
      type: "number", id: key, min: 1, max, value: s[key], "aria-label": label,
      onchange: async (e) => {
        await set({ [key]: e.target.value });
        e.target.value = state.settings[key];
      },
    });
  return [
    h("div", { className: "head" }, h("h2", {}, "Settings")),
    h("fieldset", {},
      h("legend", {}, "Automatic saves"),
      check("onChange", "Save when tabs change", "Saves about 2 seconds after a change. A new entry starts every 5 minutes, or when you close a window or several tabs."),
      h("div", { className: "option" },
        h("input", { type: "checkbox", id: "onTimer", checked: s.onTimer, onchange: (e) => set({ onTimer: e.target.checked }) }),
        h("div", { className: "inline" },
          h("label", { htmlFor: "onTimer" }, "Save every"), number("timerMinutes", "Minutes between saves", 1440), "minutes")),
      check("onExit", "Keep the previous session", "When Firefox closes, restarts or crashes, your last open tabs are listed under Automatic the next time it starts."),
      h("div", { className: "inline" }, "Keep the newest", number("keepAuto", "Automatic saves to keep", 500), "automatic saves"),
      h("p", {}, "The 5 newest previous sessions are kept as well. Older automatic saves are removed when a new one is added. Sessions under Saved are never removed.")),
    h("fieldset", {},
      h("legend", {}, "Appearance"),
      h("div", { className: "choices", role: "radiogroup", "aria-label": "Theme" },
        [["system", "Match system"], ["light", "Light"], ["dark", "Dark"]].map(([value, label]) =>
          h("label", {}, h("input", { type: "radio", name: "theme", value, checked: s.theme === value, onchange: () => set({ theme: value }) }), label))),
      check("badge", "Show the number of open tabs on the icon")),
    h("fieldset", {},
      h("legend", {}, "Backup"),
      h("p", {}, "Removing Session Mate from Firefox also deletes its sessions. A backup file holds all of them, so you can import them again."),
      h("div", { className: "actions" },
        h("button", { type: "button", onclick: attempt(backUp) }, "Back up all sessions"),
        h("button", { type: "button", onclick: () => $("#backup-file").click() }, "Import backup"),
        h("button", { type: "button", onclick: attempt(clearAuto) }, "Delete automatic saves"))),
  ];
}

async function backUp() {
  const ids = Object.keys(state.index);
  if (!ids.length) throw new Error("There are no sessions to back up yet.");
  toast("Preparing backup…");
  const sessions = await getSessions(ids);
  saveFile(FORMATS.json.make(sessions), FORMATS.json.type, fileName(`Session Mate backup ${new Date().toISOString().slice(0, 10)}`, "json"));
  toast(`Backed up ${plural(sessions.length, "session")}.`);
}

async function importBackup(file) {
  toast("Importing backup…");
  const { sessions, unreadable } = parseBackup(await file.text());
  const { added, duplicates } = await send("add", { sessions });
  toast([
    `Imported ${plural(added, "session")}.`,
    duplicates && `Skipped ${duplicates.toLocaleString()} you already have.`,
    unreadable && `${plural(unreadable, "session")} could not be read.`,
  ].filter(Boolean).join(" "));
}

async function clearAuto() {
  const ids = Object.values(state.index).filter((s) => s.kind === "auto").map((s) => s.id);
  if (!ids.length) throw new Error("There are no automatic saves to delete.");
  await remove(ids, `Deleted ${plural(ids.length, "automatic save")}.`);
}

// ---------- Drawing and live updates ----------

async function renderMain() {
  const renderId = ++state.renderId;
  const { view, id } = route();
  const content = view === "settings" ? settingsView() : view === "session" ? await sessionView(id) : await openView();
  // A newer request may have finished first.
  if (renderId === state.renderId) main.replaceChildren(...content);
}

const render = attempt(async () => {
  renderNav();
  await renderMain();
});

/** Finds sessions whose name or tabs match. Tabs are only loaded while a search is active. */
async function search() {
  const query = $("#search").value.trim().toLowerCase();
  let matches = null;
  if (query) {
    const sessions = await getSessions(Object.keys(state.index));
    if (query !== $("#search").value.trim().toLowerCase()) return;
    matches = new Set(
      sessions
        .filter((s) => nameOf(s).toLowerCase().includes(query)
          || s.windows.some((w) => w.tabs.some((t) => `${t.title}\n${t.url}`.toLowerCase().includes(query))))
        .map((s) => s.id),
    );
  }
  state.query = query;
  state.matches = matches;
  await render();
}

function debounce(task, ms) {
  let timer;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(task, ms);
  };
}

const openTabsChanged = debounce(() => {
  if (route().view === "open" && !document.hidden) render();
}, 300);
for (const event of ["onCreated", "onRemoved", "onMoved", "onAttached"]) browser.tabs[event].addListener(openTabsChanged);
browser.tabs.onUpdated.addListener(openTabsChanged, { properties: ["title", "url", "pinned", "favIconUrl"] });
document.addEventListener("visibilitychange", openTabsChanged);

browser.storage.onChanged.addListener(attempt(async (changes, area) => {
  if (area === "session" && changes.saveError?.newValue) {
    toast(`Automatic save failed: ${changes.saveError.newValue}`, { error: true });
  }
  if (area !== "local") return;
  if (changes.settings) {
    state.settings = cleanSettings(changes.settings.newValue);
    applyTheme(state.settings.theme);
  }
  if (!changes.index) return;
  const before = route();
  state.index = changes.index.newValue ?? {};
  if (state.query) return search();
  renderNav();
  const after = route();
  // Only redraw the main area when what it shows has changed, so scrolling and typing are not interrupted.
  if (before.view !== after.view || before.id !== after.id || (after.id && changes[`session:${after.id}`])) await renderMain();
}));

browser.runtime.onMessage.addListener((message) => {
  if (message?.type !== "progress" || $("#toast").hidden) return;
  const bar = $("#toast progress");
  if (!bar) return;
  bar.max = message.total;
  bar.value = message.done;
  $("#toast span").textContent = `Restoring ${message.done.toLocaleString()} of ${plural(message.total, "tab")}…`;
});

window.addEventListener("hashchange", () => {
  render();
  main.scrollTop = 0;
});
$("#settings-link").addEventListener("click", () => go("#settings"));
$("#search").addEventListener("input", debounce(attempt(search), 150));
$("#name-cancel").addEventListener("click", () => $("#name-dialog").close());
$("#backup-file").addEventListener("change", attempt(async (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (file) await importBackup(file);
}));
document.addEventListener("click", (event) => {
  for (const menu of document.querySelectorAll("details.menu[open]")) if (!menu.contains(event.target)) menu.open = false;
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  for (const menu of document.querySelectorAll("details.menu[open]")) {
    menu.open = false;
    menu.querySelector("summary").focus();
  }
});

showVersion();
attempt(async () => {
  [state.index, state.settings] = await Promise.all([getIndex(), getSettings()]);
  applyTheme(state.settings.theme);
  await render();
  const { saveError } = await browser.storage.session.get("saveError");
  if (saveError) toast(`The last automatic save failed: ${saveError}`, { error: true });
})();
