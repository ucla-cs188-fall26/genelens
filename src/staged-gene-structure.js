import {collectGeneStructureModelsWork,projectGeneStructureModelsWork} from './gene-structure-model-work.js';
import {trackProjectionScheduler} from './staged-track-projection.js';

const empty=Object.freeze([]);
function sourceScope(input){
  const {state,chromosomeOverview:overview}=input;
  const matches=overview?.genome===state.genome&&overview?.chrom===state.chrom&&state.overlays?.genes!==false&&state.overlays?.[overview.track?.id]!==false;
  return {owner:input.owner,genome:state.genome,chrom:state.chrom,overview:matches?overview:null,
    tracks:(input.data?.tracks||[]).filter(track=>track.kind==='genes'&&state.overlays?.genes!==false&&state.overlays?.[track.id]!==false)};
}
const sameSource=(a,b)=>!!a&&!!b&&a.owner===b.owner&&a.genome===b.genome&&a.chrom===b.chrom&&a.overview===b.overview&&a.tracks.length===b.tracks.length&&a.tracks.every((track,index)=>track===b.tracks[index]);
const sameView=(a,b)=>!!a&&!!b&&a.min===b.min&&a.max===b.max&&a.center===b.center&&a.selected===b.selected;

/** One fair continuation for complete source collection and current-view work.
 * No partial catalogue is published. Compatible last-view context is explicitly
 * noncurrent; it never lends callback or picking authority to pending work. */
export function createStagedGeneStructure({scheduler=trackProjectionScheduler,workQuantum=2048,onChange=()=>{}}={}){
  let active=true,input=null,scope=null,catalogue=null,ready=null,job=null,pending=null,failure=null,intent=null;
  const current=()=>{try{return active&&input?.isCurrent()===true;}catch{return false;}};
  function notify(){try{onChange();}catch{}}
  function cancel(){
    if(pending!==null){scheduler.cancel(pending);pending=null;}
    const previous=job;job=null;previous?.work.return();
  }
  function schedule(){
    if(!current()||pending!==null||!job)return;
    let scheduling=true,synchronous=false;
    try{
      pending=scheduler.schedule(()=>{if(scheduling){synchronous=true;return;}step();});
      scheduling=false;
      if(synchronous)throw TypeError('Projection scheduler must defer continuations.');
    }catch(error){scheduling=false;cancel();failure=error;notify();}
  }
  function begin(){
    if(!current()||job||failure||ready?.scope===scope&&sameView(ready.view,input.view))return;
    const captured={scope,view:input.view,kind:catalogue?'view':'source',work:null};
    const isCurrent=()=>current()&&job===captured&&scope===captured.scope&&(captured.kind==='source'||sameView(input.view,captured.view));
    const options={workQuantum,isCurrent};
    // Capture source inputs now; mutable render-owned latest data is never read
    // during a scheduled collection continuation.
    captured.work=catalogue?projectGeneStructureModelsWork(catalogue,captured.view,options):
      collectGeneStructureModelsWork({state:{genome:scope.genome,chrom:scope.chrom,overlays:{}},data:{tracks:scope.tracks},chromosomeOverview:scope.overview},options);
    job=captured;schedule();
  }
  function step(){
    pending=null;const captured=job;
    if(!current()||!captured){cancel();return;}
    try{
      const next=captured.work.next();
      if(job!==captured||!current())return;
      if(!next.done){schedule();return;}
      job=null;
      if(captured.kind==='source'){catalogue=next.value;begin();}
      else{ready={scope,view:captured.view,result:next.value};notify();}
    }catch(error){
      if(job!==captured)return;
      cancel();failure=error;notify();
    }
  }
  return Object.freeze({
    commit(next){
      if(!active)return;
      const nextScope=sourceScope(next),sourceChanged=!sameSource(scope,nextScope),viewChanged=!sameView(input?.view,next.view);
      if(sourceChanged||viewChanged)intent=Object.freeze({});
      input=next;
      if(sourceChanged){cancel();scope=nextScope;catalogue=null;ready=null;failure=null;}
      else if(viewChanged){if(job?.kind==='view')cancel();failure=null;}
      begin();
    },
    read(next){
      const matching=sameSource(scope,sourceScope(next)),known=matching&&ready?.scope===scope?ready.result:null;
      const capturedIntent=intent;
      const complete=current()&&matching&&known&&sameView(ready.view,next.view);
      return {status:complete?'ready':matching&&failure?'unavailable':'pending',genes:known?.genes||empty,displayed:known?.displayed||empty,isCurrent:()=>current()&&intent===capturedIntent&&matching&&ready?.result===known&&sameView(ready?.view,input?.view)&&sameView(input?.view,next.view)};
    },
    dispose(){if(!active)return;active=false;cancel();input=null;scope=null;catalogue=null;ready=null;failure=null;intent=null;}
  });
}
