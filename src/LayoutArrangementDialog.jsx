import React from 'react';
import Modal from './WorkspaceModal.jsx';
import LayoutArrangement from './LayoutArrangement.jsx';

export default function LayoutArrangementDialog({layout,presentation,onChange,onClose}) {
  return <Modal title={`Arrange ${layout} layout`} onClose={onClose}><LayoutArrangement layout={layout} presentation={presentation} onChange={onChange}/></Modal>;
}
