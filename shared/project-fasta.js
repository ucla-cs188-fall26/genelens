import {replay} from './model.js';
import {exportFasta} from './import-format.js';

// Project exports use acknowledged document state, never the browsing projection
// or an editor's unpublished draft. History is an explicit event-count snapshot.
export function projectExportState(work, historyIndex = null) {
  if (!work || typeof work.id !== 'string' || !work.state) throw new Error('No working construct is available.');
  const historical = historyIndex !== null;
  if (historical && (!Number.isSafeInteger(historyIndex) || historyIndex < 0 || !Array.isArray(work.events) || historyIndex > work.events.length || !work.initial)) throw new Error('Invalid historical construct snapshot.');
  const state = historical ? replay(work.initial, work.events, historyIndex) : work.state;
  if (typeof state.sequence !== 'string') throw new Error('The construct has no recorded sequence.');
  return state;
}

export function projectFastaExport(work, historyIndex = null) {
  const state = projectExportState(work, historyIndex);
  return exportFasta(state.sequence, `project-${work.id}${historyIndex !== null ? ` history-${historyIndex}` : ''}`);
}
