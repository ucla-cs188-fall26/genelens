import React from 'react';
import Modal from './WorkspaceModal.jsx';
import {ImportPreview} from './ImportPreview.jsx';

export default function WorkspaceImportDialog({state,referenceState,chromosomes,workspaceId,revision,pending=false,onInputIntent,onImport,onError,onClose}) {
  return <Modal title="Import into BioLens" onClose={onClose}>{pending&&<p role="status">Import in progress. Closing does not cancel records already being saved.</p>}<ImportPreview state={state} referenceState={referenceState} chromosomes={chromosomes} workspaceId={workspaceId} revision={revision} pending={pending} onInputIntent={onInputIntent} onImport={onImport} onError={onError}/></Modal>;
}
