// Retakes the README and Firefox Add-ons screenshots from the real extension, filled with made-up sessions.
// Works on Windows, macOS and Linux. Needs Node.js 24 and Firefox 140 or later, and nothing else.
//
// Usage: node assets/make_screenshots.mjs [path to Firefox]
//
// Writes assets/screenshots/<view>-light.png and <view>-dark.png, and assets/store/*.png.
// Firefox runs hidden with an empty temporary profile and no network access. Your own profile is never used.
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ADDON_ID = "session-mate@session-mate";
const UUID = "5e551011-0000-4000-8000-000000000001";
const PAGE = `moz-extension://${UUID}`;
const README_SIZE = { width: 1120, height: 720 };
// The largest size Firefox Add-ons shows, so it is saved at 1x.
const STORE_SIZE = { width: 1280, height: 800 };

// ---------- Made-up data. The .example domain is reserved, so none of these sites exist. ----------

const COLOURS = { "tiles.example": "#c2603a", "hearthandoak.example": "#7a5a3c", "planner.example": "#3b6fb5", "lumenlighting.example": "#d09a1e", "citytrams.example": "#c43d4b", "stays.example": "#3f8f5f", "fado.example": "#6a4c93", "journal.example": "#2f4858", "library.example": "#8a3f5f", "notes.example": "#e0a030", "mail.example": "#3a7ca5", "calendar.example": "#4f8a5b", "recipes.example": "#b5533c" };
const favicon = (host) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="4" fill="${COLOURS[host]}"/><text x="8" y="12" font-family="sans-serif" font-size="11" font-weight="700" text-anchor="middle" fill="#fff">${host[0].toUpperCase()}</text></svg>`)}`;

const tab = (host, path, title, extra = {}) => ({ url: `https://${host}/${path}`, title, ...extra });
const MAIL = tab("mail.example", "inbox", "Inbox", { pinned: true });
const CALENDAR = tab("calendar.example", "week", "This week", { pinned: true });

const KITCHEN = [
  [
    tab("planner.example", "kitchen/layout", "Kitchen layout, version 3", { pinned: true }),
    tab("tiles.example", "zellige/sage", "Zellige wall tiles in sage", { active: true }),
    tab("tiles.example", "guides/grout", "How to choose a grout colour"),
    tab("hearthandoak.example", "worktops/oak", "Solid oak worktops, cut to size"),
    tab("hearthandoak.example", "care", "Oiling and caring for oak worktops"),
    tab("lumenlighting.example", "pendants", "Pendant lights for kitchen islands"),
    tab("journal.example", "small-kitchens", "Twelve small kitchens that feel bigger"),
  ],
  [
    tab("planner.example", "kitchen/budget", "Kitchen budget", { active: true }),
    tab("hearthandoak.example", "quote", "Request a worktop quote"),
    tab("tiles.example", "delivery", "Delivery times and samples"),
    tab("notes.example", "builder-questions", "Questions for the builder"),
  ],
];
const LISBON = [[
  tab("stays.example", "lisbon/alfama", "Two-bedroom flat in Alfama, Lisbon", { active: true }),
  tab("citytrams.example", "lisbon/28", "Tram 28 route and stops"),
  tab("fado.example", "tonight", "Fado houses open tonight"),
  tab("recipes.example", "custard-tarts", "Where to find the best custard tarts"),
  tab("journal.example", "lisbon-tiles", "Lisbon's tile museum, room by room"),
  tab("notes.example", "packing", "Packing list"),
]];
const READING = [[
  tab("library.example", "memory/working", "Working memory and attention: a review", { active: true }),
  tab("library.example", "memory/sleep", "Sleep and long-term memory"),
  tab("journal.example", "note-taking", "Does handwriting help you remember?"),
  tab("notes.example", "chapter-2", "Chapter 2 outline"),
]];
const MORNING = [[MAIL, CALENDAR, tab("notes.example", "today", "Today", { active: true })]];
const OPEN_NOW = [
  MAIL, CALENDAR,
  tab("notes.example", "today", "Today"),
  tab("recipes.example", "lentil-soup", "Red lentil soup"),
  tab("tiles.example", "zellige/sage", "Zellige wall tiles in sage"),
  tab("planner.example", "kitchen/budget", "Kitchen budget"),
];

function at(daysAgo, hours, minutes) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return date.setHours(hours, minutes, 0, 0);
}
let count = 0;
const session = (name, windows, savedAt, reason = "manual") => ({
  id: `sample-session-${++count}`, name, reason, savedAt, createdAt: savedAt,
  kind: reason === "manual" ? "saved" : "auto",
  windows: windows.map((tabs) => ({ tabs })),
  icons: Object.fromEntries(windows.flat().map((t) => new URL(t.url).host).map((host) => [host, favicon(host)])),
});
const SESSIONS = [
  session("Kitchen renovation", KITCHEN, at(1, 18, 24)),
  session("Lisbon in March", LISBON, at(3, 20, 5)),
  session("Thesis reading", READING, at(6, 14, 40)),
  session("Morning tabs", MORNING, at(12, 8, 30)),
  session("", [OPEN_NOW], at(0, 8, 12), "change"),
  session("", [...KITCHEN, ...MORNING], at(1, 22, 47), "exit"),
  session("", [KITCHEN[0]], at(1, 17, 52), "timer"),
  session("", LISBON, at(2, 21, 16), "change"),
];

// ---------- Firefox, driven over WebDriver BiDi ----------

function findFirefox() {
  const places = [
    process.argv[2],
    process.env.FIREFOX,
    "/Applications/Firefox.app/Contents/MacOS/firefox",
    process.env.ProgramFiles && join(process.env.ProgramFiles, "Mozilla Firefox", "firefox.exe"),
    "/usr/bin/firefox",
  ];
  const found = places.find((path) => path && existsSync(path));
  if (!found) throw new Error("Firefox was not found. Give its path: node assets/make_screenshots.mjs <path to Firefox>");
  return found;
}

function startFirefox(profile, home) {
  const prefs = {
    "extensions.webextensions.uuids": JSON.stringify({ [ADDON_ID]: UUID }),
    // Every connection goes to a closed local port, so nothing reaches the internet.
    "network.proxy.type": 1,
    "network.proxy.http": "127.0.0.1", "network.proxy.http_port": 9,
    "network.proxy.ssl": "127.0.0.1", "network.proxy.ssl_port": 9,
    "browser.startup.page": 0,
    "browser.shell.checkDefaultBrowser": false,
    "datareporting.policy.dataSubmissionEnabled": false,
    "ui.prefersReducedMotion": 1,
  };
  writeFileSync(join(profile, "user.js"), Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join("\n"));
  const firefox = spawn(findFirefox(), ["--headless", "--no-remote", "--profile", profile, "--remote-debugging-port", "0", "--remote-allow-system-access"], {
    stdio: ["ignore", "ignore", "pipe"],
    // Newer Firefox versions allow automation to open extension pages through the variable, older ones through the option.
    // A temporary home folder, so Firefox neither needs nor touches its usual folders in yours.
    env: { ...process.env, HOME: home, CFFIXED_USER_HOME: home, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" },
  });
  const address = new Promise((resolve, reject) => {
    let log = "";
    firefox.stderr.on("data", (data) => {
      log += data;
      const match = /WebDriver BiDi listening on (ws:\/\/\S+)/.exec(log);
      if (match) resolve(match[1]);
    });
    firefox.on("error", reject);
    firefox.on("exit", () => reject(new Error(`Firefox closed early.\n${log}`)));
    setTimeout(() => reject(new Error(`Firefox did not start in 40 seconds.\n${log}`)), 40_000).unref();
  });
  return { firefox, address };
}

async function connect(address) {
  const socket = new WebSocket(`${address}/session`);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error("Could not connect to Firefox"));
  });
  const waiting = new Map();
  let lastId = 0;
  socket.onmessage = ({ data }) => {
    const reply = JSON.parse(data);
    const request = waiting.get(reply.id);
    if (!request) return;
    waiting.delete(reply.id);
    clearTimeout(request.timer);
    if (reply.type === "error") request.reject(new Error(`${request.method}: ${reply.message}`));
    else request.resolve(reply.result);
  };
  return (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++lastId;
      const timer = setTimeout(() => reject(new Error(`${method}: no answer in 20 seconds`)), 20_000);
      waiting.set(id, { method, resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
}

// ---------- Taking the pictures ----------

function releaseVersion() {
  // The newest release, so the pictures do not look like a test build. v1.0.0 until there is one.
  const tags = execFileSync("git", ["tag", "--sort=-v:refname"], { cwd: ROOT, encoding: "utf8" }).split(/\r?\n/);
  return tags.find((tag) => /^v\d+\.\d+\.\d+$/.test(tag)) ?? "v1.0.0";
}

async function main() {
  const temp = mkdtempSync(join(tmpdir(), "session-mate-shots-"));
  const profile = join(temp, "profile");
  const extension = join(temp, "extension");
  const home = join(temp, "home");
  mkdirSync(profile);
  // macOS protects these folders if Firefox has to make them, and then they cannot be deleted.
  for (const folder of ["Downloads", "Library/Application Support", "Library/Caches"]) mkdirSync(join(home, folder), { recursive: true });
  cpSync(join(ROOT, "extension"), extension, { recursive: true });
  const versionFile = join(extension, "lib", "version.js");
  writeFileSync(versionFile, readFileSync(versionFile, "utf8").replace("v0.0.0-dev", releaseVersion()));
  for (const folder of ["screenshots", "store"]) mkdirSync(join(ROOT, "assets", folder), { recursive: true });

  const { firefox, address } = startFirefox(profile, home);
  const closed = new Promise((resolve) => firefox.once("exit", resolve));
  try {
    const call = await connect(await address);
    await call("session.new", { capabilities: {} });
    await call("webExtension.install", { extensionData: { type: "path", path: extension } });
    const context = (await call("browsingContext.getTree")).contexts[0].context;

    const open = (path) => call("browsingContext.navigate", { context, url: `${PAGE}/${path}`, wait: "complete" });
    const run = async (body, ...args) => {
      const { type, exceptionDetails } = await call("script.callFunction", {
        functionDeclaration: `async (json) => { const args = JSON.parse(json); ${body} }`,
        arguments: [{ type: "string", value: JSON.stringify(args) }],
        target: { context }, awaitPromise: true,
      });
      if (type === "exception") throw new Error(exceptionDetails.text);
    };
    const waitFor = (test) => run(`
      for (let i = 0; i < 100; i++) {
        if (${test}) { await document.fonts.ready; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return; }
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error("The page never showed: " + ${JSON.stringify(test)});`);
    // Starts from a blank page: Firefox only resizes ordinary pages, and a fresh page has no search left in it.
    const startAt = async (viewport, scale) => {
      await call("browsingContext.navigate", { context, url: "about:blank", wait: "complete" });
      await call("browsingContext.setViewport", { context, viewport, devicePixelRatio: scale });
    };
    const capture = async (file, clip) => {
      const { data } = await call("browsingContext.captureScreenshot", { context, origin: "viewport", ...(clip && { clip }) });
      writeFileSync(join(ROOT, "assets", file), Buffer.from(data, "base64"));
      console.log(`Wrote assets/${file}`);
    };

    await open("manager.html");
    await run(`
      const [sessions, tabs] = args;
      const { putSessions } = await import(browser.runtime.getURL("lib/store.js"));
      await browser.runtime.sendMessage({ type: "settings", patch: { onChange: false, onExit: false } });
      await browser.storage.local.clear();
      await browser.storage.local.set({ settings: { onChange: false, onExit: false } });
      await putSessions(sessions, {});
      // Unloaded tabs show their title without visiting the site.
      for (const { url, title } of tabs) await browser.tabs.create({ url, title, discarded: true, active: false });`, SESSIONS, OPEN_NOW);

    const views = {
      session: async () => {
        await open("manager.html#session=sample-session-1");
        await waitFor(`document.querySelectorAll(".tab").length === 11`);
      },
      search: async () => {
        await open("manager.html#session=sample-session-1");
        await waitFor(`document.querySelectorAll(".tab").length === 11`);
        await run(`const box = document.querySelector("#search"); box.value = "tile"; box.dispatchEvent(new Event("input", { bubbles: true }));`);
        await waitFor(`document.querySelectorAll(".tab").length === 3`);
      },
      settings: async () => {
        await open("manager.html#settings");
        await waitFor(`document.querySelector("#onChange")`);
        // Show the defaults. The switches were turned off only to keep the sample data still.
        await run(`for (const id of ["onChange", "onExit"]) document.querySelector("#" + id).checked = true;
          // Scroll bars look different on each system.
          document.querySelector("#main").style.scrollbarWidth = "none";`);
      },
      popup: async () => {
        await open("popup.html");
        await waitFor(`document.querySelectorAll("#recent .row").length === 5`);
      },
    };

    for (const theme of ["light", "dark"]) {
      await open("manager.html");
      await run(`localStorage.setItem("theme", args[0]); const { settings } = await browser.storage.local.get("settings"); await browser.storage.local.set({ settings: { ...settings, theme: args[0] } });`, theme);
      for (const [name, show] of Object.entries(views)) {
        await startAt(README_SIZE, 2);
        await show();
        if (name === "popup") {
          const { result } = await call("script.evaluate", { expression: "Math.ceil(document.body.getBoundingClientRect().height)", target: { context }, awaitPromise: false });
          await capture(`screenshots/popup-${theme}.png`, { type: "box", x: 0, y: 0, width: 344, height: result.value });
          continue;
        }
        await capture(`screenshots/${name}-${theme}.png`);
        if (theme === "light" || name === "session") {
          await startAt(STORE_SIZE, 1);
          await show();
          await capture(`store/${name}-${theme}.png`);
        }
      }
    }
    await call("browser.close").catch(() => {});
  } finally {
    const timer = setTimeout(() => firefox.kill(), 5000);
    if (firefox.exitCode === null) await closed;
    clearTimeout(timer);
    // Firefox's helper processes can write for a moment after it closes.
    try {
      rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch (error) {
      console.warn(`Could not delete the temporary folder ${temp}: ${error.message}`);
    }
  }
}

await main();
process.exit(0);
