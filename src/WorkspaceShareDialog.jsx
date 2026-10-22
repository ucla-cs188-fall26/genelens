import React from 'react';
import {Share2} from 'lucide-react';
import Modal from './WorkspaceModal.jsx';

export default function WorkspaceShareDialog({invite,role,effectiveRole=null,status='ready',replaceAllowed,onClose,onRoleChange,onReplace,onCopy,onRefresh}) {
  return <Modal title="Collaborate on this genome" onClose={onClose}>
    <p>
      Opening this dialog does not change access. Create or replace a link deliberately.
      Existing members keep their current access when a link is replaced.
    </p>
    <label className="field-label">Workspace invitation</label>
    <input readOnly aria-label="Invitation link" value={invite}/>
    <p role="status">{status==='pending'?'Reading or saving invitation…':status==='failed'?'Invitation state unconfirmed. Read the saved invitation before copying or replacing.':invite?`Current link: ${effectiveRole==='viewer'?'Viewer (read-only)':'Editor'}.`:'No invitation link exists.'}</p>
    {status==='failed'&&<button onClick={onRefresh}>Read saved invitation</button>}
    <label>Invitation role <select aria-label="Invitation role" disabled={!replaceAllowed||status==='pending'} value={role} onChange={onRoleChange}><option value="editor">Editor</option><option value="viewer">Viewer (read-only)</option></select></label>
    {invite&&effectiveRole&&role!==effectiveRole&&<p>Proposed role not saved. Copy still uses the current {effectiveRole} link.</p>}
    <button disabled={!replaceAllowed||status!=='ready'} onClick={onReplace}>{invite?'Replace invitation with selected role':'Create invitation with selected role'}</button>
    <button className="primary" disabled={!invite||status!=='ready'||!effectiveRole} onClick={onCopy}><Share2 size={15}/>Copy invitation{effectiveRole?` (${effectiveRole})`:''}</button>
    <small>
      Creating a new invitation replaces the previous link. Existing
      members keep access.
    </small>
  </Modal>;
}
