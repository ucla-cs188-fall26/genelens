import fs from "node:fs/promises";
import path from "node:path";
import { createSnapshotWriter } from './persistence-queue.js';
const dir = path.resolve(process.env.BIOLENS_DATA || "data");
const file = path.join(dir, "workspaces.json");
export let db = { users: {}, sessions: {}, workspaces: {} };
const presentationTypes = new Set(['view', 'selection', 'overlay']);
const historyIndexes = new WeakMap();
/** Separate stream indexes retain legacy total ordering and payloads for deterministic replay. */
export function indexWorkspaceHistory(workspace) {
  const events = workspace.events || [], previous = historyIndexes.get(workspace);
  const append = previous && previous.events === events && previous.count <= events.length &&
    (!previous.count || events[previous.count - 1]?.id === previous.lastId) &&
    previous.documents === workspace.documentEvents && previous.presentation === workspace.presentationEvents;
  if (!append) { workspace.documentEvents = []; workspace.presentationEvents = []; }
  for (let index = append ? previous.count : 0; index < events.length; index++) {
    const event = events[index];
    (presentationTypes.has(event.type) ? workspace.presentationEvents : workspace.documentEvents).push(event.id);
  }
  historyIndexes.set(workspace, { events, count: events.length, lastId: events.at(-1)?.id, documents: workspace.documentEvents, presentation: workspace.presentationEvents });
  workspace.snapshots ||= [];
  if (workspace.state && workspace.revision > 0 && workspace.revision % 50 === 0 && !workspace.snapshots.some(snapshot => snapshot.revision === workspace.revision)) {
    workspace.snapshots.push({ revision: workspace.revision, sequenceRevision: workspace.state.sequenceRevision?.id || null, state: structuredClone(workspace.state) });
  }
}
export async function init() {
  await fs.mkdir(dir, { recursive: true });
  try {
    db = JSON.parse(await fs.readFile(file, "utf8"));
    for (const workspace of Object.values(db.workspaces || {})) indexWorkspaceHistory(workspace);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
export const save = createSnapshotWriter({
  snapshot: () => {
    for (const workspace of Object.values(db.workspaces || {})) indexWorkspaceHistory(workspace);
    return JSON.stringify(db);
  },
  persist: async text => {
    await fs.writeFile(file + '.tmp', text);
    await fs.rename(file + '.tmp', file);
  },
});
