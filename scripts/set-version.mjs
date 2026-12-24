// Stamps a release tag into the extension before packaging. Run on the build machine only.
// Usage: node scripts/set-version.mjs v1.2.3   or   v1.2.3-branch-name.4
import { readFileSync, writeFileSync } from "node:fs";

const tag = process.argv[2] ?? "";
const match = /^v(\d+\.\d+\.\d+)(?:-[a-z0-9-]+\.(\d+))?$/.exec(tag);
if (!match) {
  console.error("Usage: set-version.mjs vX.Y.Z or vX.Y.Z-label.N");
  process.exit(1);
}
// Firefox versions hold numbers only, so a branch build uses its build number as a fourth part.
const numeric = match[2] ? `${match[1]}.${match[2]}` : match[1];

const root = new URL("../extension/", import.meta.url);
const manifestFile = new URL("manifest.json", root);
const manifest = readFileSync(manifestFile, "utf8");
writeFileSync(manifestFile, manifest.replace('"version": "0.0.0"', `"version": "${numeric}"`));

const versionFile = new URL("lib/version.js", root);
writeFileSync(versionFile, readFileSync(versionFile, "utf8").replace("v0.0.0-dev", tag));

if (JSON.parse(readFileSync(manifestFile, "utf8")).version !== numeric) {
  console.error("The manifest version was not updated.");
  process.exit(1);
}
console.log(`Stamped ${tag} (manifest version ${numeric})`);
