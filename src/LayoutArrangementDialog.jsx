import LegacyLayoutReview from './LegacyLayoutReview.jsx';
import React from 'react';
import Modal from './WorkspaceModal.jsx';
import LayoutArrangement from './LayoutArrangement.jsx';

export default function LayoutArrangementDialog({layout,presentation,onChange,onClose,draftOwner,draftOpening,isCurrentDraft,legacyMigration,onImportLegacy,onKeepWorkspace,layoutStorageError}) {
  return <Modal title={`Arrange ${layout} layout`} onClose={onClose}>{layoutStorageError&&<p role="alert">{layoutStorageError}</p>}<LegacyLayoutReview migration={legacyMigration} onCopy={onImportLegacy} onKeep={onKeepWorkspace}/><LayoutArrangement layout={layout} presentation={presentation} onChange={onChange} draftOwner={draftOwner} draftOpening={draftOpening} isCurrentDraft={isCurrentDraft}/></Modal>;
}
