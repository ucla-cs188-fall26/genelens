import React from 'react';
import Modal from './WorkspaceModal.jsx';
import WorkspaceStatusbar from './WorkspaceStatusbar.jsx';
import NavigationTimingDiagnostics from './NavigationTimingDiagnostics.jsx';

/** Same live subscription and original guarded callbacks as the footer.
 * Closing the presentation never stops saving or starts a retry. */
export default function WorkspaceStatusDialog({onClose,statusProps,timing,commands}){
 return <Modal title="Workspace save and synchronization status" onClose={onClose}><div className="workspace-status-content"><p>Current workspace status. Pausing queued writes does not cancel requests already sent. Local drafts and retained operations remain separate from acknowledged DNA.</p><WorkspaceStatusbar {...statusProps} commands={commands}/><NavigationTimingDiagnostics timing={timing}/></div></Modal>;
}
