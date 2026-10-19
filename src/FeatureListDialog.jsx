import React from 'react';
import Modal from './WorkspaceModal.jsx';
import {FeatureList} from './FeatureList.jsx';

export default function FeatureListDialog({data,view,onSelect,onClose}) {
  return <Modal title="Genomic evidence records" onClose={onClose}><FeatureList data={data} view={view} onSelect={onSelect}/></Modal>;
}
