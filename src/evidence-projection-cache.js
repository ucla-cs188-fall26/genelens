import {visibleEvidenceFragments} from './scene-targets.js';
import {isSignalTrack,projectSignal,projectIntervals,signalMaximum} from './track-projection.js';
import {withoutDisplayedGuideSites} from '../shared/guide-presentation.js';

export function sameEvidenceRecord(a,b){return Boolean(a&&b&&(a.id&&b.id?a.id===b.id:a.name===b.name&&(a.recordStart??a.start)===(b.recordStart??b.start)));}
export function prioritizeEvidence(records,selected,limit){const index=records.findIndex(record=>sameEvidenceRecord(record,selected));return index>=limit?[records[index],...records.slice(0,limit-1)]:records.slice(0,limit);}

export function projectViewportEvidence({tracks=[],overlays={},min,max,limit,excludeGenes=false,displayedGuides=null,maxima=null}){
  return tracks.filter(track=>(!excludeGenes||track.kind!=='genes')&&overlays[track.kind]!==false&&overlays[track.id]!==false).map(track=>{
    const features=displayedGuides?withoutDisplayedGuideSites(track,displayedGuides):track.features||[];
    const sourceEnd=track.viewportCoverage?.sourceEnd;
    const visible=visibleEvidenceFragments(features,min,max,sourceEnd),signal=isSignalTrack(track);
    const projected=signal?projectSignal(visible,min,max,limit):projectIntervals(visible,min,max,limit,{sourceEnd});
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
// Match the existing strict-equality predicate, including its asymmetric ID
// fallback: a selected truthy ID may still match an ID-less record by name/start.
// Map's NaN equality is intentionally excluded because the oracle uses ===.
function evidenceMatchIndex(records){
  const ids=new Map(),all=new Map(),idless=new Map();
  const add=(map,record,index)=>{
    const name=record.name,start=record.recordStart??record.start;
    if(name!==name||start!==start)return;
    let positions=map.get(name);if(!positions){positions=new Map();map.set(name,positions);}
    if(!positions.has(start))positions.set(start,index);
  };
  records.forEach((record,index)=>{
    if(!record)return;
    if(record.id&&!ids.has(record.id))ids.set(record.id,index);
    add(all,record,index);if(!record.id)add(idless,record,index);
  });
  return selected=>{
    if(!selected)return -1;
    const name=selected.name,start=selected.recordStart??selected.start;
    const fallback=name!==name||start!==start?undefined:(selected.id?idless:all).get(name)?.get(start);
    const exact=selected.id?ids.get(selected.id):undefined;
    return exact===undefined?(fallback??-1):fallback===undefined?exact:Math.min(exact,fallback);
  };
}
function projectionSelectionIndex(projection){
  const visible=evidenceMatchIndex(projection.visible),projected=evidenceMatchIndex(projection.projected);
  return selected=>{
    const exact=visible(selected),injected=exact>=0&&projected(projection.visible[exact])<0;
    return [injected?exact:-1,injected?0:projected(selected)];
  };
}
/** One mounted reader, previous-call immutable projections. Selection affects ordering and
 * exact-record injection, not unchanged evidence geometry. Compare every output
 * field and actual record reference/order, never an id-only scientific shortcut. */
export function createEvidenceSelectionReader(select=selectViewportEvidence){
  let previous=new Map(),previousLimit,previousOverflow,previousResult;
  return (projection,selected,limit,{fullOverflow=false}={})=>{
    const result=[],next=new Map(),sameMode=limit===previousLimit&&fullOverflow===previousOverflow;
    for(const item of projection){
      const prior=next.get(item)||previous.get(item),match=prior?.match||projectionSelectionIndex(item),selection=match(selected);
      const old=next.get(item)||(sameMode?previous.get(item):null);
      let output;
      if(old&&selection[0]===old.selection[0]&&selection[1]===old.selection[1])output=old.output;
      else{
        output=select([item],selected,limit,{fullOverflow})[0];
        if(old&&identicalSelectedTrack(output,old.output))output=old.output;
      }
      next.set(item,{match,selection,output});result.push(output);
    }
    previous=next;previousLimit=limit;previousOverflow=fullOverflow;
    if(previousResult&&identicalItems(result,previousResult))return previousResult;
    previousResult=result;
    return result;
  };
}
