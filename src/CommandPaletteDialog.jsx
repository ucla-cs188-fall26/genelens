import React from 'react';
import Modal from './WorkspaceModal.jsx';

export default function CommandPaletteDialog({onClose,onTutorial,onLayout,onSearch,onBrowser,onAnnotations}) {
  return <Modal title="Command palette" onClose={onClose}><div className="command-list">
    <button onClick={onTutorial}>Personalized tutorial</button>
    {['studio','immersive'].map(name=><button key={name} onClick={()=>onLayout(name)}>Switch to {name==='studio'?'Studio':'Immersive'}</button>)}
    <button onClick={onSearch}>Search genome</button>
    <button onClick={onBrowser}>Open conventional sequence browser</button>
    <button onClick={onAnnotations}>Manage annotations</button>
  </div></Modal>;
}
