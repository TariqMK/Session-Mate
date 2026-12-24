// Session data rules: building, comparing, pruning and validating sessions. No browser calls, so it can be unit tested.

export const DEFAULT_SETTINGS = {
  theme: "system",
  onChange: true,
  onTimer: false,
  timerMinutes: 10,
  onExit: true,
  keepAuto: 20,
  badge: true,
};

const NEW_ENTRY_AFTER_MS = 5 * 60 * 1000;
const MASS_CLOSE_TABS = 3;
const KEEP_PREVIOUS = 5;
const MAX_ICON_LENGTH = 6000;

const clamp = (value, min, max, fallback) => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) && number > 0 ? Math.min(max, Math.max(min, number)) : fallback;
};

export function cleanSettings(raw = {}) {
  const d = DEFAULT_SETTINGS;
  const flag = (key) => (typeof raw[key] === "boolean" ? raw[key] : d[key]);
  return {
    theme: ["system", "light", "dark"].includes(raw.theme) ? raw.theme : d.theme,
    onChange: flag("onChange"),
    onTimer: flag("onTimer"),
    timerMinutes: clamp(raw.timerMinutes, 1, 1440, d.timerMinutes),
    onExit: flag("onExit"),
    keepAuto: clamp(raw.keepAuto, 1, 500, d.keepAuto),
    badge: flag("badge"),
  };
}

export function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

const isIcon = (icon) =>
  typeof icon === "string" && icon.length <= MAX_ICON_LENGTH && /^data:image\//.test(icon);

/** Turns Firefox tabs into stored windows. Session Mate's own pages are left out. */
export function snapshot(tabs, ownOrigin) {
  const byWindow = new Map();
  const icons = {};
  for (const tab of [...tabs].sort((a, b) => a.windowId - b.windowId || a.index - b.index)) {
    if (!tab.url || tab.url.startsWith(ownOrigin)) continue;
    if (!byWindow.has(tab.windowId)) byWindow.set(tab.windowId, { tabs: [] });
    const saved = { url: tab.url, title: tab.title || tab.url };
    if (tab.pinned) saved.pinned = true;
    if (tab.active) saved.active = true;
    byWindow.get(tab.windowId).tabs.push(saved);
    // Only icons Firefox already holds are kept, one per site. Nothing is ever downloaded.
    const host = hostOf(tab.url);
    if (host && !Object.hasOwn(icons, host) && isIcon(tab.favIconUrl)) icons[host] = tab.favIconUrl;
  }
  return { windows: [...byWindow.values()], icons };
}

export const countTabs = (windows) => windows.reduce((sum, w) => sum + w.tabs.length, 0);

// cyrb53: a small, fast, non-cryptographic hash. It only answers "did anything change?".
function hash(text) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

const flatten = (windows, withTitles) =>
  hash(JSON.stringify(windows.map((w) => w.tabs.map((t) => [t.url, !!t.pinned, withTitles ? t.title : 0]))));

/** The short record kept in the index, so lists never have to load every tab. */
export function summarise(session) {
  const { id, name, kind, reason, createdAt, savedAt, windows } = session;
  return {
    id, name, kind, reason, createdAt, savedAt,
    windows: windows.length,
    tabs: countTabs(windows),
    print: flatten(windows, false),
    fullPrint: flatten(windows, true),
  };
}

/**
 * Decides what a change to the open tabs does to the automatic saves.
 * "update" refreshes the live entry; "create" leaves it as history and starts another.
 * A new entry starts after 5 minutes, or when a window or several tabs close, so they can be recovered.
 */
export function decideAutosave(next, live, latest) {
  if (live) {
    if (next.fullPrint === live.fullPrint) return "skip";
    const lostTabs = next.windows < live.windows || next.tabs <= live.tabs - MASS_CLOSE_TABS;
    return lostTabs || next.savedAt - live.createdAt >= NEW_ENTRY_AFTER_MS ? "create" : "update";
  }
  return latest && latest.print === next.print ? "skip" : "create";
}

export const newestFirst = (a, b) => b.savedAt - a.savedAt;

export const autoEntries = (index) =>
  Object.values(index).filter((s) => s.kind === "auto").sort(newestFirst);

/** Ids of automatic saves over the limit. Previous browser sessions have their own small allowance. */
export function idsToPrune(index, keepAuto) {
  const all = autoEntries(index);
  const previous = all.filter((s) => s.reason === "exit").slice(KEEP_PREVIOUS);
  const others = all.filter((s) => s.reason !== "exit").slice(keepAuto);
  return [...previous, ...others].map((s) => s.id);
}

/** How a saved address can be reopened. Null means Firefox does not let extensions open it. */
export function restoreTarget(url) {
  if (url === "about:newtab" || url === "about:home") return { newTab: true };
  if (url === "about:blank") return { url };
  if (url.startsWith("about:reader?")) {
    const inner = new URLSearchParams(url.slice("about:reader?".length)).get("url");
    return inner ? restoreTarget(inner) : null;
  }
  return /^https?:\/\//i.test(url) ? { url, lazy: true } : null;
}

const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");
const time = (value) =>
  Number.isFinite(value) && value > 0 && value < 8.64e15 ? value : Date.now();

/** Rebuilds a session from untrusted data, keeping known fields only. Returns null if nothing is usable. */
export function cleanSession(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.windows)) return null;
  const windows = raw.windows
    .map((w) => ({
      tabs: (Array.isArray(w?.tabs) ? w.tabs : [])
        .filter((t) => typeof t?.url === "string" && t.url)
        .map((t) => ({
          url: t.url,
          title: text(t.title, 2000) || t.url,
          ...(t.pinned === true && { pinned: true }),
          ...(t.active === true && { active: true }),
        })),
    }))
    .filter((w) => w.tabs.length);
  if (!windows.length) return null;
  const kind = raw.kind === "auto" ? "auto" : "saved";
  const icons = Object.fromEntries(
    Object.entries(raw.icons && typeof raw.icons === "object" ? raw.icons : {}).filter(([, icon]) => isIcon(icon)),
  );
  return {
    id: typeof raw.id === "string" && /^[\w-]{8,64}$/.test(raw.id) ? raw.id : crypto.randomUUID(),
    name: text(raw.name, 200).trim(),
    kind,
    reason: ["change", "timer", "exit"].includes(raw.reason) ? raw.reason : kind === "auto" ? "change" : "manual",
    createdAt: time(raw.createdAt),
    savedAt: time(raw.savedAt),
    windows,
    icons,
  };
}

export const BACKUP_FORMAT = "session-mate-backup";

/** Reads a backup file. Throws an Error with a message fit for the user. */
export function parseBackup(fileText) {
  let data;
  try {
    data = JSON.parse(fileText.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("This file is not valid JSON. Choose a Session Mate backup file.");
  }
  if (data?.format !== BACKUP_FORMAT || !Array.isArray(data.sessions)) {
    throw new Error("This is not a Session Mate backup file.");
  }
  const sessions = data.sessions.map(cleanSession);
  const valid = sessions.filter(Boolean);
  return { sessions: valid, unreadable: sessions.length - valid.length };
}
