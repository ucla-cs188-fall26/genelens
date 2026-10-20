import React from 'react';
import Modal from './WorkspaceModal.jsx';

export default function NavigationHintsDialog({onClose,onDismiss}){
 return <Modal title="Navigation and editing hints" onClose={onClose}>
  <div className="first-use-hints-text" tabIndex={0} aria-label="Schematic genome workspace guidance"><strong>Schematic genome workspace</strong><p>Drag empty space to rotate. Drag on readable sequence to select. Scroll to zoom.</p><p>Click a base or boundary to type. Pin places a note between bases. F frames the selection.</p></div>
  <button type="button" onClick={onDismiss}>Got it</button>
 </Modal>;
}
