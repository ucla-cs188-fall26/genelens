import {viewportInkAnchor,viewportInkLocationAvailability} from './viewport-ink-inspection.js';

export function viewportInkRestoreAvailability(record,{state,chromosomes=[],historyIndex,readOnly=false,navigationPending=false,current=false}){
 if(!current)return {enabled:false,reason:'The current workspace connection must be verified before restoring a saved view.'};
 if(historyIndex!==null)return {enabled:false,reason:'You can inspect this mark in history. Return to the live workspace to restore its view location.'};
 if(navigationPending)return {enabled:false,reason:'Finish navigation before restoring this saved view location.'};
 const compatible=viewportInkLocationAvailability(record,state);if(!compatible.enabled)return compatible;
 const anchor=viewportInkAnchor(record),span=Math.max(12,Math.min(4e9,anchor.span));
 let center=anchor.center,actualSpan=anchor.span;
 if(state.genome==='custom'){
  actualSpan=span;const padding=Math.min(span,state.sequence.length)/2;
  center=Math.max(state.start+padding,Math.min(state.start+state.sequence.length-padding,anchor.center));
 }else if(!readOnly){
  actualSpan=span;const size=chromosomes.find(row=>row.name===state.chrom)?.size;
  center=Math.max(span/2,Math.min(size?Math.max(span/2,size-span/2):1e12,anchor.center));
 }
 const level=anchor.sceneLevel==='genome'?'genome':anchor.sceneLevel==='chromosome'||actualSpan>=5e6?'chromosome':'sequence';
 if(center!==anchor.center||actualSpan!==anchor.span||level!==anchor.sceneLevel)return {enabled:false,reason:'The saved view location is outside the current source limits and cannot be restored exactly.'};
 return {enabled:true,reason:null};
}
