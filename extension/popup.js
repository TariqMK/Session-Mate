// Toolbar popup: saves the open tabs, lists recent sessions and opens the manager.
import { countTabs, newestFirst, snapshot } from "./lib/sessions.js";
import { counts, nameOf, plural, REASONS, when } from "./lib/format.js";
import { getIndex, getSettings } from "./lib/store.js";
import { $, applyTheme, h, restoreMessage, send, showVersion } from "./lib/ui.js";

const RECENT = 5;
const MANAGER = browser.runtime.getURL("manager.html");

function status(message, isError = false) {
  $("#status").textContent = message;
  $("#status").classList.toggle("error", isError);
  $("#status").hidden = false;
}

const attempt = (task) => async (event) => {
  event?.preventDefault();
  try {
    await task();
  } catch (error) {
    status(error.message, true);
  }
};

async function openManager(hash = "") {
  // Reuse the manager tab if one is already open.
  const open = (await browser.tabs.query({})).find((tab) => tab.url?.split("#")[0] === MANAGER);
  if (open) {
    await browser.tabs.update(open.id, { active: true, ...(hash && { url: MANAGER + hash }) });
    await browser.windows.update(open.windowId, { focused: true });
  } else {
    await browser.tabs.create({ url: MANAGER + hash });
  }
  window.close();
}

async function save(windowId) {
  const saved = await send("save", { name: $("#name").value, windowId });
  $("#name").value = "";
  status(`Saved ${plural(saved.tabs, "tab")}.`);
  await renderRecent();
}

async function renderRecent() {
  const recent = Object.values(await getIndex()).sort(newestFirst).slice(0, RECENT);
  $("#recent").replaceChildren(
    ...(recent.length
      ? recent.map((session) => {
          const auto = session.kind === "auto";
          const title = auto ? REASONS[session.reason] : nameOf(session);
          return h("li", {},
            h("button", { type: "button", className: "plain row", onclick: attempt(() => openManager(`#session=${session.id}`)) },
              h("span", { className: "truncate" }, title),
              h("span", { className: "secondary truncate" }, `${when(session.savedAt)} · ${plural(session.tabs, "tab")}`)),
            h("button", {
              type: "button",
              "aria-label": `Restore ${title}, ${when(session.savedAt)}`,
              onclick: attempt(async () => {
                status(`Restoring ${plural(session.tabs, "tab")}…`);
                status(restoreMessage(await send("restore", { id: session.id })));
              }),
            }, "Restore"));
        })
      : [h("li", { className: "empty" }, "Saved sessions appear here")]),
  );
}

showVersion();
$("#save").addEventListener("submit", attempt(() => save()));
$("#save-window").addEventListener("click", attempt(async () => save((await browser.windows.getCurrent()).id)));
$("#manage").addEventListener("click", attempt(() => openManager()));

attempt(async () => {
  applyTheme((await getSettings()).theme);
  const { windows } = snapshot(await browser.tabs.query({ windowType: "normal" }), browser.runtime.getURL(""));
  $("#open").textContent = `${counts(windows.length, countTabs(windows))} open`;
  await renderRecent();
  const { saveError } = await browser.storage.session.get("saveError");
  if (saveError) status(`The last automatic save failed: ${saveError}`, true);
})();
