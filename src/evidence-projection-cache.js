import {visibleEvidenceFragments} from './scene-targets.js';
import {isSignalTrack,projectSignal,projectIntervals,signalMaximum} from './track-projection.js';
import {withoutDisplayedGuideSites} from '../shared/guide-presentation.js';

export function sameEvidenceRecord(a,b){return Boolean(a&&b&&(a.id&&b.id?a.id===b.id:a.name===b.name&&(a.recordStart??a.start)===(b.recordStart??b.start)));}
export function prioritizeEvidence(records,selected,limit){const index=records.findIndex(record=>sameEvidenceRecord(record,selected));return index>=limit?[records[index],...records.slice(0,limit-1)]:records.slice(0,limit);}

export function projectViewportEvidence({tracks=[],overlays={},min,max,limit,excludeGenes=false,displayedGuides=null,maxima=null}){
  return tracks.filter(track=>(!excludeGenes||track.kind!=='genes')&&overlays[track.kind]!==false&&overlays[track.id]!==false).map(track=>{
    const features=displayedGuides?withoutDisplayedGuideSites(track,displayedGuides):track.features||[];
    const visible=visibleEvidenceFragments(features,min,max),signal=isSignalTrack(track);
    const projected=signal?projectSignal(visible,min,max,limit):projectIntervals(visible,min,max,limit);
    return {track,visible,projected,signal,maximum:maxima?maxima.get(track.id):signalMaximum(track.features,track)};
  });
}

// Only the immediately previous call's visible immutable track references are
// retained. New scientific layers must not invalidate unrelated measured lanes.
export function createViewportEvidenceReader(project=projectViewportEvidence){
  let previous=new Map(),result=[];
  return input=>{
    const next=new Map(),outputs=[],overlays=input.overlays||{};
    for(const track of input.tracks||[]){
      if(input.excludeGenes&&track.kind==='genes'||overlays[track.kind]===false||overlays[track.id]===false)continue;
      const guideIds=track.presentation==='guide-binding-sites'?new Set((input.displayedGuides||[]).filter(item=>item.runId===track.runId).map(item=>item.g.id)):null;
      const dependencies=[input.min,input.max,input.limit,!!input.maxima,input.maxima?.get(track.id)];
      const old=next.get(track)||previous.get(track);
      const sameGuides=guideIds===null ? old?.guideIds===null : old?.guideIds?.size===guideIds.size&&[...guideIds].every(id=>old.guideIds.has(id));
      let entry=old;
      if(!old||!sameGuides||dependencies.some((value,index)=>!Object.is(value,old.dependencies[index])))
        entry={dependencies,guideIds,projection:project({...input,tracks:[track]})[0]};
      next.set(track,entry);outputs.push(entry.projection);
    }
    previous=next;
    if(!identicalItems(result,outputs))result=outputs;
    return result;
  };
}

export function selectViewportEvidence(projections,selected,limit,{fullOverflow=false}={}){
  return projections.map(({track,visible,projected,signal,maximum})=>{
    const exact=visible.find(feature=>sameEvidenceRecord(feature,selected));
    // Never unshift into the cached projection: deselection must remove injection.
    const records=exact&&!projected.some(feature=>sameEvidenceRecord(feature,exact))?[exact,...projected]:projected;
    return {...track,signal,maximum,features:prioritizeEvidence(records,selected,limit),overflow:records.length>limit?(fullOverflow?records:records.slice(limit)):[],truncated:track.truncated||records.length>limit,visibleCount:visible.length};
  });
}

const identicalItems=(a,b)=>a.length===b.length&&a.every((value,index)=>Object.is(value,b[index]));
function identicalSelectedTrack(a,b){
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(key=>Object.prototype.hasOwnProperty.call(b,key)&&
    (key==='features'||key==='overflow'?identicalItems(a[key],b[key]):Object.is(a[key],b[key])));
}
/** One mounted reader, previous-call immutable projections. Selection affects ordering and
 * exact-record injection, not unchanged evidence geometry. Compare every output
 * field and actual record reference/order, never an id-only scientific shortcut. */
export function createEvidenceSelectionReader(select=selectViewportEvidence){
  let previous=new Map(),previousLimit,previousOverflow,previousResult;
  return (projection,selected,limit,{fullOverflow=false}={})=>{
    const result=select(projection,selected,limit,{fullOverflow}),next=new Map();
    for(let index=0;index<result.length;index++){
      const old=limit===previousLimit&&fullOverflow===previousOverflow?previous.get(projection[index]):null;
      if(old&&identicalSelectedTrack(result[index],old))result[index]=old;
      next.set(projection[index],result[index]);
    }
    previous=next;previousLimit=limit;previousOverflow=fullOverflow;
    if(previousResult&&identicalItems(result,previousResult))return previousResult;
    previousResult=result;
    return result;
  };
}
