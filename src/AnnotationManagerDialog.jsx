import React from 'react';
import Modal from './WorkspaceModal.jsx';
import {AnnotationManager} from './AnnotationManager.jsx';

export default function AnnotationManagerDialog({workspaceId,userId,isLive,state,range,chromosomes,referenceState,referenceChromosomes,readOnly,onAction,onEditNote,onError,onFocus,onClose,readContext,selectionAvailable=true,browsingReference=false,canEditNote,onReturnWorking,children}) {
  const manager=<AnnotationManager workspaceId={workspaceId} userId={userId} isLive={isLive} state={state} range={range} chromosomes={chromosomes} referenceState={referenceState} referenceChromosomes={referenceChromosomes} readOnly={readOnly} onAction={onAction} onEditNote={onEditNote} onError={onError} onFocus={onFocus} readContext={readContext} selectionAvailable={selectionAvailable} browsingReference={browsingReference} canEditNote={canEditNote} onReturnWorking={onReturnWorking}/>;
  return <Modal title="Project annotations" onClose={onClose}>{children===undefined?manager:<>{manager}{children}</>}</Modal>;
}
