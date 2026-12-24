// Display text shared by the pages and the exports: dates, counts and session names.

const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const dayYear = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

export function when(ms, now = new Date()) {
  const date = new Date(ms);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  let label = date.getFullYear() === now.getFullYear() ? day.format(date) : dayYear.format(date);
  if (date.toDateString() === now.toDateString()) label = "Today";
  else if (date.toDateString() === yesterday.toDateString()) label = "Yesterday";
  return `${label}, ${clock.format(date)}`;
}

export const fullDate = (ms) => `${dayYear.format(new Date(ms))}, ${clock.format(new Date(ms))}`;

export const plural = (count, word) => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

export const counts = (windows, tabs) => `${plural(windows, "window")}, ${plural(tabs, "tab")}`;

export const REASONS = { change: "Tabs changed", timer: "Timed save", exit: "Previous session", manual: "Saved" };

export const nameOf = (session) => session.name || fullDate(session.savedAt);
