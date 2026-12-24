// Checks the session rules: capturing, automatic save decisions, pruning, restoring and reading backups.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanSession, cleanSettings, decideAutosave, DEFAULT_SETTINGS, idsToPrune, parseBackup, restoreTarget, snapshot, summarise } from "../extension/lib/sessions.js";
import { toBackup } from "../extension/lib/exporters.js";

const MINUTE = 60_000;
const session = (urls, extra = {}) => ({
  id: "session-0001", name: "", kind: "auto", reason: "change", createdAt: 1000, savedAt: 1000, icons: {},
  windows: urls.map((w) => ({ tabs: w.map((url) => ({ url, title: url })) })),
  ...extra,
});
const sum = (urls, extra) => summarise(session(urls, extra));

test("snapshot groups by window, keeps order and leaves out Session Mate's own pages", () => {
  const tab = (windowId, index, url, extra = {}) => ({ windowId, index, url, title: url, ...extra });
  const { windows, icons } = snapshot([
    tab(2, 0, "https://c.example/"),
    tab(1, 1, "https://b.example/", { active: true, favIconUrl: "https://b.example/icon.png" }),
    tab(1, 0, "https://a.example/", { pinned: true, favIconUrl: "data:image/png;base64,AA" }),
    tab(1, 2, "moz-extension://me/manager.html"),
  ], "moz-extension://me/");
  assert.deepEqual(windows.map((w) => w.tabs.map((t) => t.url)), [["https://a.example/", "https://b.example/"], ["https://c.example/"]]);
  assert.equal(windows[0].tabs[0].pinned, true);
  assert.equal(windows[0].tabs[1].active, true);
  assert.deepEqual(icons, { "a.example": "data:image/png;base64,AA" }, "web addresses are never stored as icons");
});

test("a change updates the live entry within 5 minutes and starts a new one after", () => {
  const live = sum([["a", "b"]]);
  assert.equal(decideAutosave(sum([["a", "b"]], { savedAt: 9 * MINUTE }), live, live), "skip");
  assert.equal(decideAutosave(sum([["a", "b", "c"]], { savedAt: MINUTE }), live, live), "update");
  assert.equal(decideAutosave(sum([["a", "b", "c"]], { savedAt: 6 * MINUTE }), live, live), "create");
});

test("closing a window or several tabs keeps the earlier state as history", () => {
  const live = sum([["a", "b", "c", "d"], ["e"]]);
  assert.equal(decideAutosave(sum([["a", "b", "c", "d"]]), live, live), "create");
  assert.equal(decideAutosave(sum([["a"], ["e"]]), live, live), "create");
  assert.equal(decideAutosave(sum([["a", "b", "c"], ["e"]]), live, live), "update");
});

test("nothing is saved at startup when the tabs are the same as the latest save", () => {
  assert.equal(decideAutosave(sum([["a"]]), undefined, sum([["a"]])), "skip");
  assert.equal(decideAutosave(sum([["b"]]), undefined, sum([["a"]])), "create");
  assert.equal(decideAutosave(sum([["b"]]), undefined, undefined), "create");
});

test("pruning keeps saved sessions, the newest automatic saves and 5 previous sessions", () => {
  const index = {};
  const add = (id, kind, reason, savedAt) => { index[id] = { id, kind, reason, savedAt }; };
  add("kept", "saved", "manual", 0);
  for (let i = 1; i <= 4; i++) add(`c${i}`, "auto", "change", i);
  for (let i = 1; i <= 7; i++) add(`x${i}`, "auto", "exit", i);
  assert.deepEqual(idsToPrune(index, 2).sort(), ["c1", "c2", "x1", "x2"]);
});

test("restoreTarget allows web pages and rejects addresses Firefox blocks", () => {
  assert.deepEqual(restoreTarget("https://a.example/"), { url: "https://a.example/", lazy: true });
  assert.deepEqual(restoreTarget("about:newtab"), { newTab: true });
  assert.equal(restoreTarget("about:reader?url=https%3A%2F%2Fa.example%2Fx").url, "https://a.example/x");
  for (const url of ["about:config", "file:///etc/hosts", "javascript:alert(1)", "data:text/html,x"]) assert.equal(restoreTarget(url), null, url);
});

test("settings outside their limits are corrected", () => {
  assert.deepEqual(cleanSettings(undefined), DEFAULT_SETTINGS);
  const s = cleanSettings({ timerMinutes: "0", keepAuto: 9999, theme: "pink", onChange: "yes" });
  assert.deepEqual([s.timerMinutes, s.keepAuto, s.theme, s.onChange], [10, 500, "system", true]);
});

test("a backup reads back exactly as it was written", () => {
  const original = session([["https://a.example/"], ["https://b.example/"]], { name: "Trip", kind: "saved", reason: "manual" });
  assert.deepEqual(parseBackup(`\uFEFF${toBackup([original])}`), { sessions: [original], unreadable: 0 });
});

test("bad backups are refused with a clear message and unsafe icons are dropped", () => {
  assert.throws(() => parseBackup("nope"), /not valid JSON/);
  assert.throws(() => parseBackup('{"sessions":[]}'), /not a Session Mate backup/);
  assert.equal(cleanSession({ windows: [{ tabs: [{ url: 5 }] }] }), null);
  assert.deepEqual(cleanSession({ ...session([["a"]]), icons: { x: "https://track.example/a.png" } }).icons, {});
});

test("sessions without an id each get their own", () => {
  const { id: _id, ...raw } = session([["a"]]);
  const [first, second] = [cleanSession(raw).id, cleanSession(raw).id];
  assert.match(first, /^[0-9a-f-]{36}$/);
  assert.notEqual(first, second);
});
