// Small helpers shared by the popup and the manager page.
import { VERSION } from "./version.js";

/** Creates an element. Text always goes in as text, never as HTML, because titles come from websites. */
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key.startsWith("on")) element.addEventListener(key.slice(2), value);
    else if (key in element && key !== "list") element[key] = value;
    else element.setAttribute(key, value === true ? "" : value);
  }
  element.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

export const $ = (selector) => document.querySelector(selector);

export const send = (type, data = {}) => browser.runtime.sendMessage({ type, ...data });

export function applyTheme(theme) {
  localStorage.setItem("theme", theme);
  document.documentElement.dataset.theme = theme;
}

export const showVersion = () => {
  $("#version").textContent = VERSION;
};

/** A site's stored icon, or its first letter. Icons are never loaded from the internet. */
export function siteIcon(icon, host) {
  if (icon?.startsWith("data:image/")) return h("img", { className: "site", src: icon, alt: "", loading: "lazy" });
  const letter = [...host.replace(/^www\./, "")][0]?.toUpperCase() ?? "";
  return h("span", { className: "site letter", "aria-hidden": "true" }, letter);
}

export const restoreMessage = ({ cancelled, opened, skipped }) => {
  if (cancelled) return "Restore cancelled. The new windows were closed.";
  const main = `Restored ${opened.toLocaleString()} ${opened === 1 ? "tab" : "tabs"}.`;
  return skipped ? `${main} Skipped ${skipped.toLocaleString()} that Firefox does not let extensions open.` : main;
};
