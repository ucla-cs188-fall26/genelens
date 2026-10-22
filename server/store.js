import path from "node:path";
import { createWorkspacePersistence } from './workspace-persistence.js';
const dir = path.resolve(process.env.BIOLENS_DATA || "data");
export let db = { users: {}, sessions: {}, workspaces: {} };
const presentationTypes = new Set(['view', 'selection', 'overlay', 'browse']);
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
  db = await persistence.load();
  for (const workspace of Object.values(db.workspaces || {})) indexWorkspaceHistory(workspace);
}
const persistence = createWorkspacePersistence({
  directory: dir, getDatabase: () => db, beforeWorkspaceSave: indexWorkspaceHistory,
});
export const save = persistence.save;
export const transactAuth = persistence.transactAuth;
export const transactInvitation = persistence.transactInvitation;
export const transactRecoveryMetadata = persistence.transactRecoveryMetadata;
export const getCommittedDescriptor=persistence.getCommittedDescriptor;
export const listCommittedDescriptors=persistence.listCommittedDescriptors;
export const readCommittedWorkspace=persistence.readCommittedWorkspace;
