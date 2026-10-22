import React from 'react';
import Modal from './WorkspaceModal.jsx';
import WorkspaceStatusbar from './WorkspaceStatusbar.jsx';

/** Same live subscription and original guarded callbacks as the footer.
 * Closing the presentation never stops saving or starts a retry. */
export default function WorkspaceStatusDialog({onClose,statusProps}){
 return <Modal title="Workspace save and synchronization status" onClose={onClose}><div className="workspace-status-content"><p>Current workspace status. Pausing queued writes does not cancel requests already sent. Local drafts and retained operations remain separate from acknowledged DNA.</p><WorkspaceStatusbar {...statusProps}/></div></Modal>;
}
