import React,{useMemo} from 'react';
import Line from './StableLine.jsx';
import {Html,SceneViewInformation} from './ScenePresentationContext.jsx';
import {projectIntendedEditOnAcknowledgedScene,projectIntendedPresentation} from '../shared/edit-presentation-projection.js';
import {IntendedWorkingContext} from './IntendedWorkingContext.js';
import {broadSceneFeaturePosition} from '../shared/scene-chromosome-layout.js';
import {localXAtCoordinate} from './scene-targets.js';
import {reverseComplement} from '../shared/model.js';

const noRaycast=()=>null;
const empty=label=>({position:[0,0,0],labelPosition:[0,2.4,.6],label,lines:[]});
export function intendedPreviewBases(intendedEdit,projection,strand){
 if(projection.status!=='ready'||!projection.counts.inserted)return '';
 const sequence=intendedEdit.descriptor.inserted,length=projection.counts.inserted;
 const excerpt=strand==='-'?reverseComplement(sequence.slice(Math.max(0,length-16))):sequence.slice(0,Math.min(16,length));
 return ` · ${strand} display new bases ${excerpt}${length>16?'… (excerpt)':''}`;
}
export function planSceneEditPreview({projection,intendedEdit,view,state,chromosomes=[],level='sequence'}){
 if(projection?.status==='ready'&&intendedEdit)projection=projectIntendedEditOnAcknowledgedScene(intendedEdit,state);
 if(!projection||['none','unavailable'].includes(projection.status))return empty('');
 if(projection.status==='nonspatial')return empty(`Intended edit mapping unavailable: ${projection.reason||'intended coordinates require verified acknowledged scene mapping'}`);
 const counts=projection.counts,summary=`${counts.removed} removed / ${counts.inserted} inserted · ${projection.persistence}`;
 if(level!=='sequence'){
  const interval=projection.afterInterval;
  const position=broadSceneFeaturePosition({genome:state.genome,chrom:state.chrom,start:interval.start,end:interval.end},state,chromosomes,level);
  if(!position.every(Number.isFinite))return empty('Intended edit position unavailable.');
  const coverage=projection.mappedPieceCount>1?` · ${projection.mappedPieceCount} mapped pieces`:'';
  return {position,labelPosition:[0,.8,0],label:`1 intended edit${coverage} · ${summary}`,lines:[{kind:'count',points:[[-.2,0,0],[0,.2,0],[.2,0,0],[0,-.2,0],[-.2,0,0]]}]};
 }
 if(!Number.isFinite(view?.center)||!Number.isFinite(view?.span)||view.span<=0)return empty('Intended edit viewport unavailable.');
 const min=view.center-view.span/2,max=view.center+view.span/2,lines=[];
 for(const mark of projection.marks){
  if(mark.kind==='substitution'){
   const low=Math.max(min,mark.interval.start),high=Math.min(max,mark.interval.end);
   if(high<=low)continue;
   const left=localXAtCoordinate(low,view),right=localXAtCoordinate(high,view);
   lines.push({kind:mark.kind,points:[[left,-1.5,.6],[right,-1.5,.6],[right,1.5,.6],[left,1.5,.6],[left,-1.5,.6]]});
  }else if(mark.boundary>=min&&mark.boundary<=max){
   const x=localXAtCoordinate(mark.boundary,view);
   lines.push({kind:mark.kind,points:mark.kind==='insertion'?[[x-.16,-1.8,.6],[x,-1.5,.6],[x+.16,-1.8,.6]]:[[x-.15,-1.5,.6],[x+.15,1.5,.6],[x,0,.6],[x-.15,1.5,.6],[x+.15,-1.5,.6]]});
  }
 }
 if(!lines.length)return empty(`Intended edit outside this window · ${summary}`);
 const anchor=Math.max(min,Math.min(max,projection.afterInterval.start));
 return {position:[0,0,0],labelPosition:[localXAtCoordinate(anchor,view),2.4,.6],label:`Intended ${projection.kind} · ${summary}`,lines};
}

export default React.memo(function SceneEditPreview({intendedEdit,view,state,chromosomes,level,strand='+'}){
 const {scene:projection,context:intendedContext}=useMemo(()=>projectIntendedPresentation(intendedEdit||{},state),[intendedEdit,state]);
 const plan=useMemo(()=>planSceneEditPreview({projection,view,state,chromosomes,level}),[projection,view,state,chromosomes,level]);
 const bases=useMemo(()=>intendedPreviewBases(intendedEdit,projection,strand),[projection,intendedEdit,strand]);
 if(!plan.label)return null;
 if(!plan.lines.length)return <SceneViewInformation title="Intended edit"><span className="scene-edit-preview-label" aria-live="off">{plan.label}{bases} · preview only; source measurements unchanged.</span><IntendedWorkingContext context={intendedContext}/></SceneViewInformation>;
 return <group position={plan.position} userData={{diagnosticRole:'intended-edit-preview',operationId:projection.operationId}}>
  {plan.lines.map((line,index)=><Line key={`${line.kind}:${index}`} points={line.points} color={line.kind==='deletion'?'#f39bc6':'#ffb347'} lineWidth={2} dashed dashSize={.12} gapSize={.08} raycast={noRaycast}/>) }
  <Html position={plan.labelPosition} center style={{pointerEvents:'none',fontSize:12,width:340,maxWidth:'calc(100vw - 48px)',boxSizing:'border-box',lineHeight:1.4,background:'#18242f',color:'#ffe3ad',padding:'4px 6px',border:'1px dashed #ffb347',whiteSpace:'normal'}}><span className="scene-edit-preview-label" aria-live="off">{plan.label}{bases} · preview only; source measurements unchanged.</span><IntendedWorkingContext context={intendedContext}/></Html>
 </group>;
});
