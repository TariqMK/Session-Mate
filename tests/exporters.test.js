// Checks the export files, including awkward and hostile page titles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileName, toCsv, toHtml, toTxt } from "../extension/lib/exporters.js";

const session = {
  id: "session-0001", name: "Trip", kind: "saved", reason: "manual", createdAt: 0, savedAt: Date.UTC(2026, 0, 2), icons: {},
  windows: [{ tabs: [
    { url: "https://a.example/?x=1&y=2", title: 'Say "hi", <b>all</b>', pinned: true },
    { url: "javascript:alert(1)", title: "=HYPERLINK(\"x\")" },
  ] }],
};

test("CSV quotes special characters and disarms formulas", () => {
  const lines = toCsv([session]).split("\r\n");
  assert.equal(lines[0], "\uFEFFSession,Saved,Window,Tab,Pinned,Title,Address");
  assert.equal(lines[1], 'Trip,2026-01-02T00:00:00.000Z,1,1,Yes,"Say ""hi"", <b>all</b>",https://a.example/?x=1&y=2');
  assert.match(lines[2], /"'=HYPERLINK\(""x""\)"/);
});

test("HTML escapes titles and only links web addresses", () => {
  const html = toHtml([session]);
  assert.ok(html.includes('href="https://a.example/?x=1&amp;y=2"'));
  assert.ok(html.includes("&lt;b&gt;all&lt;/b&gt;"));
  assert.ok(!html.includes('href="javascript:'));
});

test("TXT lists each title above its address", () => {
  assert.ok(toTxt([session]).includes('Say "hi", <b>all</b>\nhttps://a.example/?x=1&y=2'));
});

test("file names are valid on every system", () => {
  assert.equal(fileName('Work: a/b "c"?', "csv"), "Work- a-b -c.csv");
  assert.equal(fileName("...", "txt"), "Session.txt");
});
