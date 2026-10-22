import React from 'react';
import {projectIntendedEditOnAcknowledgedScene} from '../shared/edit-presentation-projection.js';

export function editPreviewLabel(projection){
 if(!projection||['none','unavailable'].includes(projection.status))return '';
 if(projection.status==='nonspatial')return 'Intended edit mapping unavailable; inspect the retained editor explanation.';
 return `Intended ${projection.kind}: ${projection.counts.removed} removed / ${projection.counts.inserted} inserted · ${projection.persistence} · preview only; source measurements unchanged.`;
}

/** Same fixed SVG ruler as SequenceTracks. Display strand does not reverse its
 * canonical x axis; this overlay never becomes a base selection target. */
export function trackEditPreviewGeometry({projection,intendedEdit,state,view,left=144,right=980}){
 if(projection?.status==='ready'&&intendedEdit)projection=projectIntendedEditOnAcknowledgedScene(intendedEdit,state);
 if(projection?.status!=='ready'||!Number.isFinite(view?.center)||!Number.isFinite(view?.span)||view.span<=0)return [];
 const min=view.center-view.span/2,max=view.center+view.span/2,x=coordinate=>left+(coordinate-min)/view.span*(right-left),shapes=[];
 for(const mark of projection.marks){
  if(mark.kind==='substitution'){
   const low=Math.max(min,mark.interval.start),high=Math.min(max,mark.interval.end);
   if(high>low)shapes.push({kind:mark.kind,x:x(low),width:x(high)-x(low)});
  }else if(mark.boundary>=min&&mark.boundary<=max)shapes.push({kind:mark.kind,x:x(mark.boundary)});
 }
 return shapes;
}

export function TrackEditPreview({projection,view}){
 const shapes=trackEditPreviewGeometry({projection,view});
 if(!shapes.length)return null;
 return React.createElement('g',{'aria-label':'Intended DNA edit preview',pointerEvents:'none'},
  React.createElement('title',null,editPreviewLabel(projection)),
  ...shapes.map((shape,index)=>shape.kind==='substitution'
   ?React.createElement('rect',{key:index,x:shape.x,y:31,width:shape.width,height:24,fill:'none',stroke:'#ffb347',strokeWidth:2,strokeDasharray:'4 3'})
   :React.createElement('path',{key:index,d:shape.kind==='insertion'?`M${shape.x-4} 29 L${shape.x} 33 L${shape.x+4} 29 M${shape.x} 33 L${shape.x} 55`:`M${shape.x-5} 34 L${shape.x+5} 54 M${shape.x+5} 34 L${shape.x-5} 54`,fill:'none',stroke:shape.kind==='deletion'?'#f39bc6':'#ffb347',strokeWidth:2,strokeDasharray:shape.kind==='deletion'?'3 2':undefined})),
 );
}
