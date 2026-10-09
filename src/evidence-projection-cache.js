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

// One immutable-input entry per mounted scene; selection is deliberately not a
// geometry dependency. No cross-workspace/global cache or content guessing.
export function createViewportEvidenceReader(project=projectViewportEvidence){
  let previous=null,result;
  return input=>{
    const dependencies=[input.tracks,input.overlays,input.min,input.max,input.limit,input.excludeGenes,input.displayedGuides,input.maxima];
    if(!previous||dependencies.some((value,index)=>!Object.is(value,previous[index]))){result=project(input);previous=dependencies;}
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
/** One mounted reader, one immutable projection. Selection affects ordering and
 * exact-record injection, not unchanged evidence geometry. Compare every output
 * field and actual record reference/order, never an id-only scientific shortcut. */
export function createEvidenceSelectionReader(select=selectViewportEvidence){
  let previousProjection,previousLimit,previousOverflow,previousResult;
  return (projection,selected,limit,{fullOverflow=false}={})=>{
    const result=select(projection,selected,limit,{fullOverflow});
    if(previousResult&&projection===previousProjection&&limit===previousLimit&&fullOverflow===previousOverflow){
      for(let index=0;index<result.length;index++)if(previousResult[index]&&identicalSelectedTrack(result[index],previousResult[index]))result[index]=previousResult[index];
      if(identicalItems(result,previousResult))return previousResult;
    }
    previousProjection=projection;previousLimit=limit;previousOverflow=fullOverflow;previousResult=result;
    return result;
  };
}
