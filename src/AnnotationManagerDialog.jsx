import React from 'react';
import Modal from './WorkspaceModal.jsx';
import {AnnotationManager} from './AnnotationManager.jsx';

export default function AnnotationManagerDialog({workspaceId,userId,isLive,state,range,chromosomes,readOnly,onAction,onEditNote,onError,onFocus,onClose,readContext}) {
  return <Modal title="Project annotations" onClose={onClose}><AnnotationManager workspaceId={workspaceId} userId={userId} isLive={isLive} state={state} range={range} chromosomes={chromosomes} readOnly={readOnly} onAction={onAction} onEditNote={onEditNote} onError={onError} onFocus={onFocus} readContext={readContext}/></Modal>;
}
