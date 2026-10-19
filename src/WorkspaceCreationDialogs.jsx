import React from 'react';
import {FilePlus} from 'lucide-react';
import Modal from './WorkspaceModal.jsx';

export function NewWorkspaceDialog({name,sequence,preview,pending=false,pendingLabel='Creating sequences',onNameChange,onSequenceChange,onCreate,onClose}) {
  return <Modal title="Create a DNA sequence" onClose={onClose}>
    <p>
      Start with a blank molecule or paste DNA / FASTA. Your original
      reference work stays in its workspace.
    </p>
    <label className="field-label">Workspace name</label>
    <input value={name} onChange={onNameChange}/>
    <label className="field-label">DNA sequence (optional)</label>
    <textarea className="dna-input tall" aria-label="New DNA sequence" value={sequence} onChange={onSequenceChange} placeholder="ACGTACGT…"/>
    <div role="status">{preview.error||`${preview.records.length} separate record(s): ${preview.records.map(record=>`${record.id} · ${record.sequence.length} bases`).join('; ')}. IUPAC symbols preserved; assembly and circularity unresolved.`}</div>
    {pending&&<p role="status">{pendingLabel} in progress. Closing does not cancel records already being saved. New input is retained for your next submission.</p>}
    <button className="primary" onClick={onCreate} disabled={pending||!!preview.error}>
      <FilePlus size={15}/>
      Create workspace
    </button>
  </Modal>;
}

export function RenameWorkspaceDialog({name,onNameChange,onSave,onClose}) {
  return <Modal title="Rename workspace" onClose={onClose}>
    <input aria-label="Workspace name" value={name} onChange={onNameChange}/>
    <button className="primary" onClick={onSave}>Save name</button>
  </Modal>;
}
