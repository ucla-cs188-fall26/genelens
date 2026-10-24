import {initialState,applyAction} from '../../shared/model.js';
export const STAGED_RECORDS_PER_SOURCE=16384;
export function stagedProjectionWorkspaces(actorId){
 const make=(suffix,tracks)=>{
  const state=applyAction(initialState(),{id:'SIMULATED-load-'+suffix,type:'load',payload:{genome:'custom',chrom:'SIMULATED-stage-'+suffix,start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks}});
  state.view={...state.view,center:48,span:96,sceneLevel:'sequence',dockOpen:true};
  return {id:'SIMULATED-staged-'+suffix,owner:'SIMULATED-other-owner',members:[actorId],roles:{[actorId]:'viewer'},initial:structuredClone(state),state,events:[],revision:0};
 };
 const tracks=Array.from({length:4},(_,source)=>({id:'SIMULATED-B-source-'+source,label:'SIMULATED B source '+source,kind:'custom',type:'bed',source:'SIMULATED',sourceVersion:'SIMULATED-B-v1',assembly:'custom',contig:'SIMULATED-stage-B',features:Array.from({length:STAGED_RECORDS_PER_SOURCE},(_,index)=>({id:`SIMULATED-B-${source}-record-${index}`,name:`SIMULATED B ${source} original ${index}`,start:32,end:40,strand:'+',source:'SIMULATED',sourceVersion:'SIMULATED-B-v1'}))}));
 return [make('A',[{id:'SIMULATED-A-source',label:'SIMULATED A small source',kind:'custom',type:'bed',source:'SIMULATED',sourceVersion:'SIMULATED-A-v1',assembly:'custom',contig:'SIMULATED-stage-A',features:[{id:'SIMULATED-A-original',name:'SIMULATED A original',start:32,end:40,strand:'+'}]}]),make('B',tracks)];
}
