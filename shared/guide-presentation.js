import { guideGeometry } from './guide-geometry.js';
import {hasGuideSceneContract} from './result-adapters.js';

export function displayedGuideComplexes(state,min,max,limit=12) {
  if(state.overlays.crispr===false)return {displayed:[],total:0};
  const record=state.analyses.findLast(item=>hasGuideSceneContract(item.manifest)&&item.result?.selected?.some(guide=>guideGeometry(guide)));
  if(!record||state.overlays[`result:${record.manifest?.id||record.id}`]===false)return {displayed:[],total:0};
  const visible=record.result.selected.map(g=>({g,geometry:guideGeometry(g),runId:record.manifest?.id||record.id})).filter(({g,geometry})=>geometry&&(!g.chrom||g.chrom===state.chrom)&&geometry.site.end>min&&geometry.site.start<max);
  return {displayed:visible.slice(0,limit),total:visible.length};
}

// Only the helix's generic lane suppresses the exact records already represented
// by complexes. Other runs, overflow, and the unmodified 2D source retain access.
export function withoutDisplayedGuideSites(track,displayed) {
  if(track.presentation!=='guide-binding-sites')return track.features;
  const ids=new Set(displayed.filter(item=>item.runId===track.runId).map(item=>item.g.id));
  return track.features.filter(feature=>!ids.has(feature.sourceRecordId));
}
