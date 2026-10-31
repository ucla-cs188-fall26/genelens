import React from 'react';
import Modal from './WorkspaceModal.jsx';

export default function VersionRestoreDialog({preview,current,readOnly,onClose,onConfirm}) {
  return <Modal title="Preview version restoration" onClose={onClose}>
    <p>Workspace: {preview.workspaceName} · previewed at revision {preview.parentRevision}.</p>
    {!current&&<p role="status">This restoration preview is no longer current. Close it and review the intended workspace and version again.</p>}
    <p>Restore revision {preview.revision} as a new revision. Existing history and named versions will remain available.</p>
    <dl><dt>Sequence and locus</dt><dd>{preview.source.genome} {preview.source.chrom}: {preview.source.length.toLocaleString()} bases → {preview.target.genome} {preview.target.chrom}: {preview.target.sequence.length.toLocaleString()} bases. {preview.source.sequenceUnchanged?'Sequence unchanged.':'Working DNA will change.'}</dd>
      <dt>Genomic annotations</dt><dd>{preview.source.annotations} at preview → {preview.target.annotations.length} in the selected version; text, anchors and status revert to that version.</dd>
      <dt>View sketches</dt><dd>{preview.source.sketches} at preview → {preview.target.freeformAnnotations?.length||0} in the selected version.</dd>
      <dt>Evidence and presentation</dt><dd>The selected version's saved tracks, view and analysis metadata will be restored. External analyses will not run again.</dd></dl>
    <label className="restore-dna-preview"><span>Restored DNA preview (first 1,000 bases)</span><textarea readOnly rows={4} value={preview.target.sequence.slice(0,1000)}/></label>
    <div className="restore-preview-actions"><button onClick={onClose}>Cancel restoration</button>
    <button disabled={readOnly||!current||preview.submitting} onClick={onConfirm}>Confirm restoration</button></div>
  </Modal>;
}
