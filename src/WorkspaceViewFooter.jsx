import React from 'react';

export default function WorkspaceViewFooter({chromosomeSpan,sceneLevel,geneView,span,rotation,onDetail,onRotationChange}) {
  return <div className="view-footer">
    <div className="lod-switch">
      {[
        ['Bases',72],['Helix',500],['Gene',20000],['Chromosome',chromosomeSpan],['Genome',300000000],
      ].map(([label,targetSpan])=><button key={label}
        className={(label==='Genome'&&sceneLevel==='genome')||(label==='Chromosome'&&sceneLevel==='chromosome')||(targetSpan===72&&!geneView&&sceneLevel==='sequence'&&span<=180)||(targetSpan===500&&!geneView&&sceneLevel==='sequence'&&span>180&&span<=3000)||(label==='Gene'&&!!geneView)?'active':''}
        onClick={()=>onDetail(label,targetSpan)}>{label}</button>)}
    </div>
    <label className="rotate-control">Rotation{' '}<input aria-label="Rotate DNA" type="range" min="-3.14" max="3.14" step=".03" value={rotation} onChange={onRotationChange}/></label>
  </div>;
}
