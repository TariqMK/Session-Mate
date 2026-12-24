// Background script: automatic saves, the tab count on the icon, and every change to stored sessions.
import { autoEntries, cleanSession, cleanSettings, countTabs, decideAutosave, idsToPrune, restoreTarget, snapshot, summarise } from "./lib/sessions.js";
import { getIndex, getSessions, getSettings, putSessions, removeSessions } from "./lib/store.js";

const local = browser.storage.local;
const OWN_ORIGIN = browser.runtime.getURL("");
const SAVE_DELAY_MS = 2000;
const ALARM = "autosave";

// Storage changes run one at a time, so two saves can never overwrite each other.
let queue = Promise.resolve();
function enqueue(task) {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}

// ---------- Capturing ----------

async function capture(kind, reason, { name = "", windowId } = {}) {
  const tabs = await browser.tabs.query({ windowType: "normal", ...(windowId !== undefined && { windowId }) });
  const now = Date.now();
  return { id: crypto.randomUUID(), name, kind, reason, createdAt: now, savedAt: now, ...snapshot(tabs, OWN_ORIGIN) };
}

async function autosave(reason) {
  const settings = await getSettings();
  if (reason === "change" && !settings.onChange && !settings.onExit) return;
  const session = await capture("auto", reason);
  if (!countTabs(session.windows)) return;

  // With saving on change turned off, the latest state is still held back for "previous session".
  if (reason === "change" && !settings.onChange) {
    await local.set({ live: { session } });
    return;
  }

  const index = await getIndex();
  const { live } = await local.get("live");
  // A live entry the user has named is theirs to keep, so it is no longer updated.
  const liveEntry = index[live?.id]?.kind === "auto" ? index[live.id] : undefined;
  const latest = autoEntries(index)[0];
  const next = summarise(session);

  if (reason === "timer") {
    if (latest?.print === next.print) return;
    await putSessions([session], index);
  } else {
    const decision = decideAutosave(next, liveEntry, latest);
    if (decision === "skip") return;
    if (decision === "update") Object.assign(session, { id: liveEntry.id, createdAt: liveEntry.createdAt });
    await putSessions([session], index);
    await local.set({ live: { id: session.id } });
  }
  const old = idsToPrune(index, settings.keepAuto);
  if (old.length) await removeSessions(old, index);
}

async function runAutosave(reason) {
  try {
    await enqueue(() => autosave(reason));
    await browser.storage.session.remove("saveError");
  } catch (error) {
    console.error("Automatic save failed", error);
    await browser.storage.session.set({ saveError: String(error?.message ?? error) });
  }
}

// ---------- Start of a browser session ----------

/** Extensions cannot save while Firefox closes, so the last state held is kept as the previous session now. */
async function keepPreviousSession(settings) {
  const { live } = await local.get("live");
  if (live && settings.onExit) {
    const index = await getIndex();
    if (live.session) {
      const latest = autoEntries(index)[0];
      if (latest?.print === summarise(live.session).print) live.id = latest.id;
      else await putSessions([{ ...live.session, reason: "exit" }], index);
    }
    const [session] = index[live.id] ? await getSessions([live.id]) : [];
    if (session) {
      // If the user has kept the live entry under Saved, leave it alone and list a copy.
      const id = session.kind === "auto" ? session.id : crypto.randomUUID();
      await putSessions([{ ...session, id, name: "", kind: "auto", reason: "exit" }], index);
    }
    const old = idsToPrune(index, settings.keepAuto);
    if (old.length) await removeSessions(old, index);
  }
  await local.remove("live");
}

async function applyTimer(settings) {
  await browser.alarms.clear(ALARM);
  if (settings.onTimer) browser.alarms.create(ALARM, { periodInMinutes: settings.timerMinutes });
}

async function boot() {
  // storage.session empties when Firefox closes, which marks the first run of each browser session.
  const { booted } = await browser.storage.session.get("booted");
  if (booted) return;
  await browser.storage.session.set({ booted: true });
  const settings = await getSettings();
  await keepPreviousSession(settings);
  await applyTimer(settings);
}

// ---------- Tab count on the icon ----------

let badgeTimer;
function badgeSoon() {
  badgeTimer ??= setTimeout(() => {
    badgeTimer = undefined;
    updateBadge().catch(console.error);
  }, 50);
}

async function updateBadge() {
  const [{ badge }, tabs] = await Promise.all([getSettings(), browser.tabs.query({ windowType: "normal" })]);
  await browser.action.setBadgeBackgroundColor({ color: "#0b5f5a" });
  await browser.action.setBadgeTextColor({ color: "#ffffff" });
  await browser.action.setBadgeText({ text: !badge ? "" : tabs.length > 999 ? "999+" : String(tabs.length) });
  await browser.action.setTitle({ title: `Session Mate: ${tabs.length} open ${tabs.length === 1 ? "tab" : "tabs"}` });
}

// ---------- Restoring ----------

let cancelRestore = false;

async function restore(windows) {
  cancelRestore = false;
  const total = countTabs(windows);
  const opened = [];
  let done = 0;
  let skipped = 0;
  let lastReport = 0;
  const step = () => {
    done++;
    if (Date.now() - lastReport < 150) return;
    lastReport = Date.now();
    browser.runtime.sendMessage({ type: "progress", done, total }).catch(() => {});
  };

  for (const saved of windows) {
    const tabs = saved.tabs.map((tab) => ({ ...tab, target: restoreTarget(tab.url) })).filter((tab) => tab.target);
    const missing = saved.tabs.length - tabs.length;
    skipped += missing;
    done += missing;
    if (!tabs.length) continue;

    const activeAt = Math.max(0, tabs.findIndex((tab) => tab.active));
    const active = tabs[activeAt];
    const win = await browser.windows.create(active.target.newTab ? {} : { url: active.target.url });
    opened.push(win.id);
    if (active.pinned) await browser.tabs.update(win.tabs[0].id, { pinned: true });
    step();

    let position = 0;
    for (const [i, tab] of tabs.entries()) {
      if (cancelRestore) {
        await Promise.allSettled(opened.map((id) => browser.windows.remove(id)));
        return { cancelled: true };
      }
      if (i === activeAt) {
        position++;
        continue;
      }
      const options = { windowId: win.id, index: position, active: false };
      if (!tab.target.newTab) options.url = tab.target.url;
      // Tabs stay unloaded until selected. Firefox does not allow that for pinned tabs.
      if (tab.pinned) options.pinned = true;
      else if (tab.target.lazy) Object.assign(options, { discarded: true, title: tab.title });
      try {
        await browser.tabs.create(options);
        position++;
      } catch (error) {
        console.warn("Tab could not be opened", error);
        skipped++;
      }
      step();
    }
  }
  return { opened: total - skipped, skipped };
}

// ---------- Requests from the popup and the manager ----------

const change = (task) => () => enqueue(async () => task(await getIndex()));

const actions = {
  save: ({ name, windowId }) => enqueue(async () => {
    const session = await capture("saved", "manual", { name: String(name ?? "").trim().slice(0, 200), windowId });
    if (!countTabs(session.windows)) throw new Error("There are no tabs to save.");
    await putSessions([session], await getIndex());
    return summarise(session);
  }),

  rename: ({ id, name }) => change(async (index) => {
    const [session] = await getSessions([id]);
    if (!session) throw new Error("This session no longer exists.");
    // Naming an automatic save keeps it for good.
    await putSessions([{ ...session, name: String(name).trim().slice(0, 200), kind: "saved", reason: "manual" }], index);
  })(),

  // Returns what was deleted, so the page can offer Undo.
  delete: ({ ids }) => change(async (index) => {
    const sessions = await getSessions(ids);
    await removeSessions(ids, index);
    return sessions;
  })(),

  add: ({ sessions }) => change(async (index) => {
    const fresh = [];
    let duplicates = 0;
    for (const session of sessions.map(cleanSession).filter(Boolean)) {
      const existing = index[session.id];
      if (existing) {
        const same = existing.fullPrint === summarise(session).fullPrint && existing.name === session.name;
        if (same) {
          duplicates++;
          continue;
        }
        session.id = crypto.randomUUID();
      }
      fresh.push(session);
    }
    await putSessions(fresh, index);
    return { added: fresh.length, duplicates };
  })(),

  restore: async ({ id, window }) => {
    const [session] = await getSessions([id]);
    if (!session) throw new Error("This session no longer exists.");
    return restore(window === undefined ? session.windows : [session.windows[window]]);
  },

  cancelRestore: async () => {
    cancelRestore = true;
  },

  settings: ({ patch }) => enqueue(async () => {
    const before = await getSettings();
    const settings = cleanSettings({ ...before, ...patch });
    await local.set({ settings });
    if (before.onTimer !== settings.onTimer || before.timerMinutes !== settings.timerMinutes) await applyTimer(settings);
    // Nothing is held back once both change-based saves are off.
    if (!settings.onChange && !settings.onExit) await local.remove("live");
    badgeSoon();
    return settings;
  }),
};

browser.runtime.onMessage.addListener((message) => {
  if (!Object.hasOwn(actions, message?.type)) return undefined;
  return actions[message.type](message);
});

// ---------- Events ----------

let saveTimer;
function tabsChanged() {
  saveTimer ??= setTimeout(() => {
    saveTimer = undefined;
    runAutosave("change");
  }, SAVE_DELAY_MS);
}

function tabCountChanged() {
  badgeSoon();
  tabsChanged();
}

browser.tabs.onCreated.addListener(tabCountChanged);
browser.tabs.onRemoved.addListener(tabCountChanged);
browser.tabs.onMoved.addListener(tabsChanged);
browser.tabs.onAttached.addListener(tabsChanged);
// Title-only changes are ignored: some pages change their title every second.
browser.tabs.onUpdated.addListener(
  (_id, info) => {
    if (info.url || info.pinned !== undefined || info.status === "complete") tabsChanged();
  },
  { properties: ["url", "status", "pinned"] },
);
browser.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) return runAutosave("timer");
});
// These wake the script when Firefox starts and when the extension is installed or updated.
browser.runtime.onStartup.addListener(tabCountChanged);
browser.runtime.onInstalled.addListener(tabCountChanged);

enqueue(boot).catch(console.error);
badgeSoon();
