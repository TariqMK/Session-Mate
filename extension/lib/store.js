// Reads and writes sessions in Firefox's local storage. Each session has its own key; a small index lists them all.
import { cleanSettings, summarise } from "./sessions.js";

const local = browser.storage.local;
const key = (id) => `session:${id}`;

export const getSettings = async () => cleanSettings((await local.get("settings")).settings);
export const getIndex = async () => (await local.get("index")).index ?? {};

export async function getSessions(ids) {
  const found = await local.get(ids.map(key));
  return ids.map((id) => found[key(id)]).filter(Boolean);
}

// Only the background script calls the two functions below, one at a time, so the index stays in step.
export async function putSessions(sessions, index) {
  const changes = {};
  for (const session of sessions) {
    index[session.id] = summarise(session);
    changes[key(session.id)] = session;
  }
  await local.set({ ...changes, index });
}

export async function removeSessions(ids, index) {
  for (const id of ids) delete index[id];
  await local.set({ index });
  await local.remove(ids.map(key));
}
