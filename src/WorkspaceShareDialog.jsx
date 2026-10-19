import React from 'react';
import {Share2} from 'lucide-react';
import Modal from './WorkspaceModal.jsx';

export default function WorkspaceShareDialog({invite,role,replaceAllowed,onClose,onRoleChange,onReplace,onCopy}) {
  return <Modal title="Collaborate on this genome" onClose={onClose}>
    <p>
      Anyone with this invitation can join and edit this workspace. Each
      participant gets a named cursor, and every change is attributed in
      the timeline.
    </p>
    <label className="field-label">Workspace invitation</label>
    <input readOnly aria-label="Invitation link" value={invite}/>
    <label>Invitation role <select aria-label="Invitation role" value={role} onChange={onRoleChange}><option value="editor">Editor</option><option value="viewer">Viewer (read-only)</option></select></label>
    <button disabled={!replaceAllowed} onClick={onReplace}>Replace invitation with selected role</button>
    <button className="primary" onClick={onCopy}><Share2 size={15}/>Copy invitation</button>
    <small>
      Creating a new invitation replaces the previous link. Existing
      members keep access.
    </small>
  </Modal>;
}
