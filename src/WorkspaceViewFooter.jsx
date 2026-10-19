import React from 'react';

export default function WorkspaceViewFooter({chromosomeSpan,sceneLevel,geneView,span,rotation,onDetail,onRotationChange}) {
  return <div className="view-footer">
    <div className="lod-switch">
      {[
        ['Bases',72],['Helix',500],['Sequence overview',100000],['Gene',20000],['Chromosome',chromosomeSpan],['Genome',300000000],
      ].map(([label,targetSpan])=><button key={label}
        disabled={label==='Chromosome'&&(!Number.isSafeInteger(targetSpan)||targetSpan<=0)}
        className={(label==='Genome'&&sceneLevel==='genome')||(label==='Chromosome'&&sceneLevel==='chromosome')||(label==='Bases'&&!geneView&&sceneLevel==='sequence'&&span<=180)||(label==='Helix'&&!geneView&&sceneLevel==='sequence'&&span>180&&span<=3000)||(label==='Sequence overview'&&!geneView&&sceneLevel==='sequence'&&span>3000)||(label==='Gene'&&!!geneView)?'active':''}
        onClick={()=>{if(label==='Chromosome'&&(!Number.isSafeInteger(targetSpan)||targetSpan<=0))return;onDetail(label,targetSpan);}}>{label}</button>)}
    </div>
    <label className="rotate-control">Rotation{' '}<input aria-label="Rotate DNA" type="range" min="-3.14" max="3.14" step=".03" value={rotation} onChange={onRotationChange}/></label>
  </div>;
}
