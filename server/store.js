import fs from "node:fs/promises";
import path from "node:path";
const dir = path.resolve(process.env.BIOLENS_DATA || "data");
const file = path.join(dir, "workspaces.json");
export let db = { users: {}, sessions: {}, workspaces: {} };
const presentationTypes = new Set(['view', 'selection', 'overlay']);
/** Separate stream indexes retain legacy total ordering and payloads for deterministic replay. */
export function indexWorkspaceHistory(workspace) {
  workspace.documentEvents = (workspace.events || []).filter(event => !presentationTypes.has(event.type)).map(event => event.id);
  workspace.presentationEvents = (workspace.events || []).filter(event => presentationTypes.has(event.type)).map(event => event.id);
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
let writes = Promise.resolve();
export function save() {
  for (const workspace of Object.values(db.workspaces || {})) indexWorkspaceHistory(workspace);
  const text = JSON.stringify(db);
  writes = writes
    .catch(() => {})
    .then(async () => {
      await fs.writeFile(file + ".tmp", text);
      await fs.rename(file + ".tmp", file);
    });
  return writes;
}
