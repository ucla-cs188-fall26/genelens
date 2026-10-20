import React from 'react';

export default function WorkspaceLayoutSwitch({layout,pendingLayout,layoutError,onRequestLayout}) {
  return <>
    <div className="layout-switch" role="group" aria-label="Workspace layout" data-follow-presentation>
      {['studio','immersive'].map(name=><button key={name} aria-pressed={layout===name} onMouseDown={e=>e.preventDefault()} onClick={()=>onRequestLayout(name)}>{name==='studio'?'Studio':'Immersive'}</button>)}
    </div>
    {pendingLayout && <span className="layout-pending" role="status">Finish the active gesture or composition to switch to {pendingLayout}.</span>}
    {layoutError && <span role="alert">{layoutError}</span>}
  </>;
}
