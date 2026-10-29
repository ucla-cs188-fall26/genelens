import {resultLayersWork} from './result-layers.js';
import {projectionWorkControl,createProjectionWorkScope,drainProjectionWork} from './projection-work.js';
import {successfulAnalysisOutput} from './analysis-run.js';
import {RESULT_ADAPTERS} from './result-adapters.js';

// A presentation-only reconstruction. No current document fields, inferred
// reference mapping, or scientific requests are used to inspect old DNA.
export function createRunSnapshotInspection(record,target,workspaceId){return drainProjectionWork(createRunSnapshotInspectionWork(record,target,workspaceId));}
export function* createRunSnapshotInspectionWork(record,target,workspaceId,options={}){
 const scope=createProjectionWorkScope(options),control=projectionWorkControl(scope);control.check();
 const fail=reason=>({status:'unavailable',reason});
 const run=record?.manifest,source=run?.source;
 if(!run?.id||run.workspaceId!==workspaceId||run.scope!=='sequence'||run.status!=='completed'||!successfulAnalysisOutput(record.result))return fail('Original snapshot requires a completed sequence run from this workspace.');
 if(!source||!['project','reference'].includes(source.coordinateDomain)||![source.assembly,source.contig].every(v=>typeof v==='string'&&v.length>0&&v.trim()===v)||typeof source.sequence!=='string'||!source.sequence.length||/[^ACGTRYSWKMBDHVN]/.test(source.sequence)||!Number.isSafeInteger(source.start0)||source.start0<0||!Number.isSafeInteger(source.end0)||source.end0!==source.start0+source.sequence.length)return fail('Original run sequence or source interval is missing or malformed; reference bases were not substituted.');
 if(!target||target.runId!==run.id||target.assembly!==source.assembly||target.contig!==source.contig||target.coordinateDomain!==source.coordinateDomain||target.revision!==source.revision||!Number.isSafeInteger(target.start0)||!Number.isSafeInteger(target.end0)||target.start0<source.start0||target.end0>source.end0||target.end0<target.start0||target.start0===target.end0&&target.kind!=='boundary')return fail('Selected result does not match the original run source and bounds.');
 if(run.inputs?.sequence!==source.sequence)return fail('Executed input does not match the retained original sequence. Result offsets were not projected onto different DNA.');
 const state={genome:source.assembly,chrom:source.contig,start:source.start0,sequence:source.sequence,reference:source.coordinateDomain==='reference'?source.sequence:'',sourceVersion:source.release,sequenceRevision:{id:source.revision??null,segments:[],reference:{domain:'project-source',assembly:source.assembly,contig:source.contig,start:source.start0,length:source.sequence.length}},annotations:[],freeformAnnotations:[],analyses:[],overlays:{},tracks:[]};
 let tracks;try{tracks=yield* resultLayersWork(record,state,scope);}catch{control.check();return fail('Recorded result geometry is malformed; no unvalidated result was rendered.');}
 const spatial=['oriented-guide-sites','paired-sites','sequence-intervals'].includes(RESULT_ADAPTERS[run.module]);
 const features=[];for(const track of tracks)for(const feature of track.features){const marker=control.step('snapshot-flatten');if(marker)yield marker;features.push(feature);}
 let matching=false;
 for(const feature of features){const marker=control.step('snapshot-interval-match');if(marker)yield marker;if(feature.start===target.start0&&feature.end===target.end0){matching=true;break;}}
 // Preserve the original repeated strict-equality filter algorithm, including
 // duplicate/undefined/NaN identities. This is scheduling, not regrouping.
 if(!matching&&RESULT_ADAPTERS[run.module]==='oriented-guide-sites')for(const feature of features){const marker=control.step('snapshot-guide-match');if(marker)yield marker;if(feature.sourceRecordId==null)continue;const parts=[];for(const other of features){const next=control.step('snapshot-guide-parts');if(next)yield next;if(other.sourceRecordId===feature.sourceRecordId)parts.push(other);}if(parts.length===2&&Math.min(...parts.map(part=>part.start))===target.start0&&Math.max(...parts.map(part=>part.end))===target.end0){matching=true;break;}}
 if(spatial&&target.kind!=='boundary'&&!matching)return fail('Selected result has no matching validated original geometry. Its offsets were not displayed as a biological result.');
 const selectedRange={start:target.start0-source.start0,end:target.end0-source.start0};
 if(target.kind==='boundary')state.annotations=[{id:`snapshot-boundary:${run.id}`,kind:'pin',boundary:selectedRange.start,start:selectedRange.start,end:selectedRange.end,label:'Original result boundary',color:'#f6bd60'}];
 const selectedFeature={id:`snapshot-target:${run.id}`,kind:'Original result interval',name:target.kind==='boundary'?'Original result boundary':'Original result interval',start:target.start0,end:target.end0,genome:source.assembly,chrom:source.contig,description:'Read-only original run coordinates; not the current working DNA or an inferred reference location.'};
 return {status:'available',identity:{workspaceId,runId:run.id,revision:source.revision??null,module:run.module,coordinateDomain:source.coordinateDomain},state,data:{start:source.start0,sequence:source.sequence,tracks},target:{...target},selectedRange,selectedFeature,view:{center:(target.start0+target.end0)/2,span:Math.max(36,(target.end0-target.start0)*1.4),sceneLevel:'sequence',camera:null,theme:'dark',reducedMotion:true,pinnedCards:[],cardPositions:{}}};
}
