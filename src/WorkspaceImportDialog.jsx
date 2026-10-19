import React from 'react';
import Modal from './WorkspaceModal.jsx';
import {ImportPreview} from './ImportPreview.jsx';

export default function WorkspaceImportDialog({state,referenceState,chromosomes,workspaceId,revision,onImport,onError,onClose}) {
  return <Modal title="Import into BioLens" onClose={onClose}><ImportPreview state={state} referenceState={referenceState} chromosomes={chromosomes} workspaceId={workspaceId} revision={revision} onImport={onImport} onError={onError}/></Modal>;
}
