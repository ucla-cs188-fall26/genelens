import React from 'react';
import Modal from './WorkspaceModal.jsx';

export default function ChromosomeMetadataDialog({message,pending,onRetry,onClose}){
 return <Modal title="Chromosome metadata details" onClose={onClose}>
  <p className="chromosome-metadata-details">{message}</p>
  <p>Retry reads chromosome metadata only. It does not replace working DNA or submit a scientific job.</p>
  <button type="button" disabled={pending} onClick={onRetry}>Retry chromosome metadata</button>
 </Modal>;
}
