// Turns sessions into CSV, HTML, TXT and JSON backup files. No browser calls, so it can be unit tested.
import { BACKUP_FORMAT, countTabs } from "./sessions.js";
import { counts, fullDate, nameOf } from "./format.js";

// Page titles come from websites. A leading apostrophe stops spreadsheets running them as formulas.
const csvCell = (value) => {
  const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

export function toCsv(sessions) {
  const rows = [["Session", "Saved", "Window", "Tab", "Pinned", "Title", "Address"]];
  for (const session of sessions) {
    session.windows.forEach((win, w) =>
      win.tabs.forEach((tab, t) =>
        rows.push([
          nameOf(session), new Date(session.savedAt).toISOString(),
          String(w + 1), String(t + 1), tab.pinned ? "Yes" : "No", tab.title, tab.url,
        ])),
    );
  }
  // The BOM makes Excel read accented letters correctly.
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

const line = (value) => value.replace(/\s+/g, " ").trim();

export function toTxt(sessions) {
  return sessions
    .map((session) => {
      const head = `${line(nameOf(session))}\n${fullDate(session.savedAt)} - ${counts(session.windows.length, countTabs(session.windows))}`;
      const windows = session.windows.map(
        (win, i) => `Window ${i + 1}\n\n${win.tabs.map((t) => `${line(t.title)}\n${t.url}`).join("\n\n")}`,
      );
      return [head, ...windows].join("\n\n");
    })
    .join("\n\n----------------------------------------\n\n") + "\n";
}

const escapeHtml = (value) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function toHtml(sessions) {
  const item = ({ title, url }) =>
    /^https?:\/\//i.test(url)
      ? `<li><a href="${escapeHtml(url)}" rel="noreferrer">${escapeHtml(title)}</a><small>${escapeHtml(url)}</small></li>`
      : `<li>${escapeHtml(title)}<small>${escapeHtml(url)}</small></li>`;
  const body = sessions
    .map((session) => {
      const windows = session.windows
        .map((win, i) => `<h2>Window ${i + 1}</h2>\n<ol>\n${win.tabs.map(item).join("\n")}\n</ol>`)
        .join("\n");
      return `<section>\n<h1>${escapeHtml(nameOf(session))}</h1>\n<p>${escapeHtml(fullDate(session.savedAt))}, ${counts(session.windows.length, countTabs(session.windows))}</p>\n${windows}\n</section>`;
    })
    .join("\n");
  const title = sessions.length === 1 ? nameOf(sessions[0]) : "Session Mate export";
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
:root { color-scheme: light dark; --muted: light-dark(#566063, #b0b6b7); }
body { font: 16px/1.5 system-ui, sans-serif; max-width: 760px; margin: 40px auto; padding: 0 20px; }
h1 { font-size: 24px; margin: 0; } h2 { font-size: 16px; margin: 32px 0 8px; } p { margin: 4px 0 0; }
section + section { margin-top: 64px; } ol { padding-left: 32px; } li { margin: 8px 0; }
a { color: light-dark(#0b6e69, #5cc5bc); } p, small { color: var(--muted); } small { display: block; overflow-wrap: anywhere; }
</style>
</head>
<body>
${body}
</body>
</html>
`;
}

export const toBackup = (sessions) =>
  JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: new Date().toISOString(), sessions }, null, 1);

export const FORMATS = {
  csv: { make: toCsv, type: "text/csv", label: "Spreadsheet (CSV)" },
  html: { make: toHtml, type: "text/html", label: "Web page (HTML)" },
  txt: { make: toTxt, type: "text/plain", label: "Plain text (TXT)" },
  json: { make: toBackup, type: "application/json", label: "Backup (JSON)" },
};

/** A file name that is valid on Windows, macOS and Linux. */
export function fileName(name, extension) {
  const safe = name.replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]+/gu, "-").replace(/\s+/g, " ").replace(/^[.\s-]+|[.\s-]+$/g, "");
  return `${[...safe].slice(0, 80).join("").trim() || "Session"}.${extension}`;
}
