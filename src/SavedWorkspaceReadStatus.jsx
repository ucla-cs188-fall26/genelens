import React from 'react';

export default function SavedWorkspaceReadStatus({status,onRetry}){
  if(!status)return null;
  const reading=status.status==='reading';
  return <section className="saved-workspace-read-status" aria-label="Saved workspace read status">
    <p role={reading?'status':'alert'}>{reading?'Reading saved workspace…':`Saved workspace refresh unavailable. Current document and local changes retained. ${status.message}`}</p>
    <button disabled={reading} onClick={onRetry}>Retry saved workspace</button>
  </section>;
}
