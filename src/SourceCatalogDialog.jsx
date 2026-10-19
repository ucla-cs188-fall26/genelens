import React from 'react';
import Modal from './WorkspaceModal.jsx';
import TrackCatalog from './TrackCatalog.jsx';

export default function SourceCatalogDialog({workspaceId,genome,enabledTracks,onAdd,onClose}) {
  return <Modal title="UCSC track catalog" onClose={onClose}>
    <TrackCatalog key={workspaceId+':'+genome} workspaceId={workspaceId} genome={genome} enabledTracks={enabledTracks} onAdd={onAdd}/>
  </Modal>;
}
