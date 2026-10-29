import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {initialState,applyAction} from '../shared/model.js';
import {dispatchComputation,reserveComputation} from '../server/computation-policy.js';
import {tools} from '../shared/examples.js';
import {researchProjects} from '../shared/research-examples.js';
import {settleOriginalTerminalStatus} from '../src/use-history-inspection-intent.js';
import {useOriginalToolRunStatus} from '../src/use-original-tool-run-status.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';

const label=node=>text(node).replace(/\s+/g,' ').trim();
const button=(f,name)=>{const node=f.find(item=>item.type==='button'&&label(item)===name);assert.ok(node,name);return node;};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
let serial=0;
async function fixture(action,mode,run){
 const id='completion-intent-'+(++serial),actorId='actor',kind=action==='optimization'?'motif':'rare',provider=action==='optimization'?'local-optimizer':'local-research',state=applyAction(initialState(),{id:'source',type:'load',payload:{genome:'custom',chrom:'original-A',start:0,sequence:'ACGTACGT'}}),work={id,state,initial:state,events:[],revision:0,computationRuns:[]};
 const requests=[],recorded=[],inspected=[],exports=[],errors=[],refreshes=[],executionReached=deferred(),executionGate=deferred(),summaryReached=deferred(),summaryGate=deferred(),recordReached=deferred(),recordGate=deferred(),statusReached=deferred(),statusGate=deferred(),statusResponse=deferred(),statusApplied=deferred(),statusFailed=deferred();let persists=0,executions=0,holdSummary=false,holdStatus=false,monitoringPaused=false,statusReads=0,registrySnapshot=work.computationRuns;
 await dispatchComputation({workspace:work,userId:actorId,action,provider,input:{kind,input:{sequence:state.sequence,pattern:'AC',marker:'history-B'}},context:state,authorization:{trigger:'user',requestId:'original-history-B'},persist:async()=>{persists++;},execute:async()=>({status:'completed',marker:'history-B',metrics:{}})});
 if(mode==='kind-ABA')await dispatchComputation({workspace:work,userId:actorId,action,provider,input:{kind:action==='optimization'?'codon':researchProjects.find(([id])=>id!==kind)[0],input:{protein:'MA',marker:'other-tool'}},context:null,authorization:{trigger:'user',requestId:'other-tool-history'},persist:async()=>{persists++;},execute:async()=>({status:'completed',marker:'other-tool',metrics:{}})});
 // Observe only AFTER the actual hook invokes the actual field setter. This
 // provides an IO-completion barrier without waiting for a render inside act.
 const services={realWorkspaceFields:true,useOriginalToolRunStatus:options=>{const message=useOriginalToolRunStatus({...options,setManifest:next=>{options.setManifest(next);statusApplied.resolve();}});if(message)statusFailed.resolve();return message;},download:(name,data)=>exports.push({name,data}),workspaceJobs:{async refresh(workspaceId){refreshes.push(workspaceId);registrySnapshot=[...work.computationRuns];}},useWorkspaceJobs:()=>({computations:registrySnapshot,monitoringPaused}),api:async(path,body)=>{
  requests.push({path,body});
  if(path==='/research/artifacts')return [];
  if(path.endsWith('/computation-policies')){if(holdSummary){summaryReached.resolve();await summaryGate.promise;}return {runs:work.computationRuns.map(({input,output,context,...summary})=>structuredClone(summary))};}
  const original=work.computationRuns.find(record=>path.endsWith('/'+record.id));if(original){if(holdStatus&&original.id!=='original-history-B'&&original.id!=='other-tool-history'){statusReads++;statusReached.resolve();await statusGate.promise;try{if(statusReads===1&&mode==='status-read-failure')throw Error('Controlled status read unavailable');if(statusReads===1&&mode==='status-identity-mismatch')return {...structuredClone(original),userId:'foreign-actor'};return structuredClone(original);}finally{statusResponse.resolve();}}return structuredClone(original);}
  if(path.startsWith('/optimize/')||body&&path.includes('/research/')){
   const {computation,...data}=body,input=action==='optimization'?{kind,input:data}:{kind,input:body.input},authorization=action==='optimization'?computation:{...computation,requestId:body.runId};
   const result=await dispatchComputation({workspace:work,userId:actorId,action,provider,input,context:state,authorization,persist:async()=>{persists++;},execute:async()=>{executions++;executionReached.resolve();await executionGate.promise;if(mode==='unknown-failure')throw TypeError('Controlled uncertain local result');return {status:'completed',marker:'computation-A',metrics:{}};}});
   if(mode==='lost-response')throw TypeError('Controlled response lost after durable completion');return result;
  }
  throw Error('Unexpected controlled API path '+path);
 }};
 const props={state,workspaceId:id,workspaceRevision:0,historyToken:{eventCount:0,headEventId:null},actorId,annotationUserId:actorId,onError:message=>errors.push(message),onRecord:async(...args)=>{recorded.push(args);recordReached.resolve();if(mode==='recording-error')await recordGate.promise;},onInspectRun:(manifest,result)=>inspected.push({manifest,result})};
 activateWorkspaceFieldActor(actorId);workspaceFieldStore.set(workspaceFieldStore.acquire(id,action==='optimization'?'optimization':'research','kind',kind),kind);
 try{await mountedProviderUI(action==='optimization'?'OptimizationPanel.jsx':'ResearchPanel.jsx',props,services,async parent=>{
  const childProps=()=>parent.find(node=>node.props.action===action&&node.props.onRestore).props;
  await mountedProviderUI('RecoveredComputationRuns.jsx',childProps(),services,async child=>run({parent,child,childProps,work,requests,recorded,inspected,exports,errors,refreshes,executionReached,executionGate,summaryReached,summaryGate,recordReached,recordGate,statusReached,statusGate,statusResponse,statusApplied,statusFailed,holdStatus(){holdStatus=true;},observeMonitor(){registrySnapshot=[...work.computationRuns];},pauseMonitoring(){monitoringPaused=true;},resumeMonitoring(){monitoringPaused=false;},holdEmptyLookup(){holdSummary=true;},kind,runName:action==='optimization'?'Run optimization':'Run research model',exportName:action==='optimization'?'Export solution':'Export research result',executions:()=>executions,persists:()=>persists,holdOutstanding(){const input=JSON.parse(parent.find(node=>node.type==='textarea').props.value);reserveComputation(work,actorId,{action,provider,input:{kind,input},context:state,authorization:{trigger:'user',requestId:'outstanding-original-A'}});holdSummary=true;}}));
 });}finally{executionGate.resolve();summaryGate.resolve();recordGate.resolve();statusGate.resolve();}
}
function displayed(f){const exporting=f.parent.find(node=>node.type==='button'&&node.props['aria-label']===f.exportName);assert.ok(exporting,'Actual displayed result can be exported');exporting.props.onClick();return JSON.parse(f.exports.at(-1).data);}
async function inspectB(f){await f.child.act(async()=>button(f.child,'Inspect recorded output').props.onClick());const original=displayed(f);assert.equal(original.manifest.id,'original-history-B');assert.equal(original.result.marker,'history-B');}
async function changeActor(f,actorId){
 await f.parent.act(async()=>{activateWorkspaceFieldActor(null);activateWorkspaceFieldActor(actorId);});
 await f.parent.render({actorId,annotationUserId:actorId});
}

for(const action of ['optimization','research']){
 test(`actual ${action} completed/lost-response/recording-error A never replaces newer history B, but original A stays recorded`,{timeout:15000},async()=>{
  const scientific={id:'exact-original',status:'running',inputs:{marker:'original'},source:{contig:'original'},output:null},settled=settleOriginalTerminalStatus(scientific,{id:'exact-original',status:'completed',finishedAt:'2026-10-20T00:00:00.000Z',inputs:{marker:'wrong'},source:{contig:'wrong'},output:{marker:'must-not-copy'}});
  assert.equal(settled.status,'completed');assert.equal(settled.inputs,scientific.inputs);assert.equal(settled.source,scientific.source);assert.equal(settled.output,null);assert.equal(settleOriginalTerminalStatus(scientific,{id:'other',status:'completed'}),scientific);assert.equal(settleOriginalTerminalStatus(scientific,{id:scientific.id,status:'unknown'}),scientific);assert.equal(settleOriginalTerminalStatus(settled,{id:scientific.id,status:'failed'}),settled);
  for(const mode of ['completed','lost-response','unknown-failure','recording-error'])await fixture(action,mode,async f=>{
   let pending;await f.parent.act(async()=>{const run=button(f.parent,f.runName);assert.equal(run.props.disabled,false);pending=run.props.onClick();await f.executionReached.promise;});
   const original=f.work.computationRuns.at(-1);assert.notEqual(original.id,'original-history-B');assert.equal(original.status,'running');const ordinaryStrip=f.parent.find(node=>node.props?.className==='tool-strip').children.filter(node=>node?.type==='button');assert.ok(ordinaryStrip.length);assert.ok(ordinaryStrip.every(node=>node.props.disabled===true),'Ordinary noninspection busy mode switching remains locked');const activeRun=f.parent.find(node=>node.type==='button'&&node.props.className==='primary run-solver');assert.match(label(activeRun),action==='optimization'?/Solving/:/Running research model/,'The original operation is actually busy before history inspection');
   if(mode==='recording-error'){f.executionGate.resolve();await f.parent.act(async()=>f.recordReached.promise);}
   await inspectB(f);const inspectionStrip=f.parent.find(node=>node.props?.className==='tool-strip').children.filter(node=>node?.type==='button');assert.ok(inspectionStrip.every(node=>node.props.disabled===false),'Readonly inspection mode navigation stays available while the original private job is busy');
   if(mode==='recording-error')f.recordGate.reject(Error('Controlled event recording failed after newer inspection'));else f.executionGate.resolve();
   await f.parent.act(async()=>pending);
   const current=displayed(f);assert.equal(current.manifest.id,'original-history-B');assert.equal(current.result.marker,'history-B');assert.equal(current.manifest.recordingError,undefined);
   assert.equal(original.status,mode==='unknown-failure'?'unknown':'completed');if(mode==='unknown-failure')assert.equal(original.output,undefined);else assert.equal(original.output.marker,'computation-A');assert.equal(f.executions(),1);assert.ok(f.persists()>=4);assert.ok(f.refreshes.length>=2);assert.deepEqual(f.errors,[]);
   assert.equal(f.recorded.length,['lost-response','unknown-failure'].includes(mode)?0:1);if(f.recorded.length){assert.equal(f.recorded[0][1].manifest.id,original.id);assert.equal(f.recorded[0][1].result.marker,'computation-A');assert.equal(f.recorded[0][2],f.work.id);}
   assert.equal(f.inspected.at(-1).manifest.id,'original-history-B');const released=f.parent.find(node=>node.type==='button'&&node.props.className==='primary run-solver');assert.equal(label(released),f.runName,'Retired completion still releases the actual busy presentation');assert.equal(released.props.disabled,true,'Recorded inspection is readonly even after busy releases');const beforeReadonlyRun=f.requests.length;await f.parent.act(async()=>released.props.onClick());assert.equal(f.requests.length,beforeReadonlyRun,'Readonly inspection never resubmits the recorded inputs');await f.parent.act(async()=>button(f.parent,'Return to current draft').props.onClick());assert.equal(button(f.parent,f.runName).props.disabled,mode==='unknown-failure','Original unknown outcome stays blocked; proven completed original draft releases busy and is runnable');const retained=workspaceFieldStore.inspectDeclaredField(f.work.id,(action==='optimization'?'optimization':'research')+':tool:'+f.kind,'runManifest');assert.equal(retained.value.id,original.id,'Returning retains the exact original in-flight identity');if(mode==='unknown-failure'){const beforeUnknownRun=f.requests.length;await f.parent.act(async()=>button(f.parent,f.runName).props.onClick());assert.equal(f.requests.length,beforeUnknownRun,'Unknown original outcome cannot be duplicated even through a literal disabled callback');}
   const posts=f.requests.filter(request=>request.body&&(request.path.startsWith('/optimize/')||request.path.includes('/research/')));assert.equal(posts.length,1);if(action==='optimization'){const {computation,...input}=posts[0].body;assert.deepEqual(original.input,{kind:f.kind,input});assert.equal(original.id,computation.requestId);}else{assert.deepEqual(original.input,{kind:f.kind,input:posts[0].body.input});assert.equal(original.id,posts[0].body.runId);}
  });
 });

 test(`actual ${action} late completion preserves newer input, input ABA, actor and replay without dropping original recording`,{timeout:15000},async()=>{
  for(const boundary of ['input','input-ABA','actor','actor-ABA','source-ABA','replay','replay-ABA','kind-ABA','paused-ABA','unknown-ABA','status-read-failure','status-identity-mismatch'])await fixture(action,boundary==='kind-ABA'?'kind-ABA':boundary==='unknown-ABA'?'unknown-failure':boundary.startsWith('status-')?boundary:'completed',async f=>{
   let pending;await f.parent.act(async()=>{pending=button(f.parent,f.runName).props.onClick();await f.executionReached.promise;});const original=f.work.computationRuns.at(-1),input=()=>f.parent.find(node=>node.type==='textarea'),oldInput=input().props.value;
   if(boundary.startsWith('input')){await f.parent.act(async()=>input().props.onChange({target:{value:'{"marker":"newer-unsent-input"}'}}));if(boundary==='input-ABA')await f.parent.act(async()=>input().props.onChange({target:{value:oldInput}}));}
   if(boundary==='actor')await changeActor(f,'other');
   if(['actor-ABA','paused-ABA','unknown-ABA','status-read-failure','status-identity-mismatch'].includes(boundary)){await changeActor(f,'other');await changeActor(f,'actor');}
   if(boundary==='source-ABA'){const state=f.parent.props().state;await f.parent.render({state:{...state,chrom:'other-source'}});await f.parent.render({state});}
   if(boundary==='replay')await f.parent.render({readOnly:true,replayRevision:1});
   if(boundary==='replay-ABA'){await f.parent.render({readOnly:true,replayRevision:1});await f.parent.render({readOnly:false,replayRevision:null});}
   if(boundary==='kind-ABA'){
    const row=f.child.find(node=>node.type==='div'&&node.children.includes('other-tool-history'));assert.ok(row);const inspect=row.children.find(node=>node.type==='button'&&label(node)==='Inspect recorded output');await f.child.act(async()=>inspect.props.onClick());
    const choices=action==='optimization'?tools:researchProjects,returning=button(f.parent,choices.find(([id])=>id===f.kind)[1]);assert.equal(returning.props.disabled,false);await f.parent.act(async()=>returning.props.onClick());
   }
   const freshVerification=['actor-ABA','replay-ABA','kind-ABA','paused-ABA','status-read-failure','status-identity-mismatch'].includes(boundary);if(freshVerification)f.holdStatus();if(boundary==='paused-ABA'){f.pauseMonitoring();await f.parent.render({});}
   f.executionGate.resolve();await f.parent.act(async()=>pending);
   // A retired callback cannot refresh a replacement owner. Model an actual
   // independent current-monitor observation, then retain fresh-ID verification.
   if(freshVerification){f.observeMonitor();await f.parent.render({});}
   assert.equal(f.inspected.some(item=>item.result.marker==='computation-A'),false);assert.equal(f.inspected.length,boundary==='kind-ABA'?1:0);assert.equal(f.parent.find(node=>node.type==='button'&&node.props['aria-label']===f.exportName),undefined);assert.equal(original.status,boundary==='unknown-ABA'?'unknown':'completed');assert.equal(f.recorded.length,boundary==='unknown-ABA'?0:1);if(f.recorded.length)assert.equal(f.recorded[0][1].manifest.id,original.id);assert.deepEqual(f.errors,[]);assert.equal(f.executions(),1);
   if(boundary==='input')assert.equal(input().props.value,'{"marker":"newer-unsent-input"}');if(boundary==='input-ABA')assert.equal(input().props.value,oldInput);
   if(['input-ABA','source-ABA'].includes(boundary)){assert.equal(button(f.parent,f.runName).props.disabled,false,'A proven terminal original must not leave its same-input pending blocker stranded within the same owner');const empty=f.parent.find(node=>node.props.className==='empty-solution');assert.match(text(empty),/Original run completed/);assert.match(text(empty),/availability is not known/);assert.match(text(empty),/Durable computation history/);assert.match(text(empty),/Inspect recorded output/);}
   if(freshVerification){
    assert.equal(button(f.parent,f.runName).props.disabled,true,'Old callback cannot settle a later owner before its fresh original-ID verification');
    if(boundary==='paused-ABA'){assert.equal(f.requests.filter(item=>item.path.endsWith('/'+original.id)).length,0,'Monitoring pause is not bypassed');f.resumeMonitoring();await f.parent.render({});}
    await f.parent.act(async()=>f.statusReached.promise);assert.equal(button(f.parent,f.runName).props.disabled,true);
    await f.child.act(async()=>button(f.child,'Refresh recorded status').props.onClick());await f.parent.render({});assert.equal(f.requests.filter(item=>item.path.endsWith('/'+original.id)).length,1,'A registry refresh while original verification is pending coalesces into its same GET');
    if(boundary.startsWith('status-')){
     await f.parent.act(async()=>{f.statusGate.resolve();await f.statusResponse.promise;});await f.statusFailed.promise;
     const message=f.parent.find(node=>node.props['aria-label']==='Original run status verification');assert.ok(message);assert.match(text(message),/could not be verified/);assert.equal(button(f.parent,f.runName).props.disabled,true);assert.equal(f.requests.filter(item=>item.path.endsWith('/'+original.id)).length,1);
     await f.parent.render({});await f.parent.render({});assert.equal(f.requests.filter(item=>item.path.endsWith('/'+original.id)).length,1,'Ordinary renders never retry failed verification');
     await f.child.act(async()=>button(f.child,'Refresh recorded status').props.onClick());await f.parent.render({});await f.parent.act(async()=>f.statusApplied.promise);
    }else await f.parent.act(async()=>{f.statusGate.resolve();await f.statusApplied.promise;});
    assert.equal(button(f.parent,f.runName).props.disabled,false,'Fresh authenticated exact-ID terminal status safely unblocks current owner');assert.equal(f.requests.filter(item=>item.path.endsWith('/'+original.id)).length,boundary.startsWith('status-')?2:1,'One coalesced GET per registry-triggered attempt, no resubmission');assert.equal(f.parent.find(node=>node.type==='button'&&node.props['aria-label']===f.exportName),undefined);assert.equal(f.inspected.some(item=>item.result.marker==='computation-A'),false);
   }
   if(boundary==='unknown-ABA'){assert.equal(button(f.parent,f.runName).props.disabled,true);assert.equal(f.requests.filter(item=>item.path.endsWith('/'+original.id)).length,1,'Only original failure reconciliation reads the unknown job; it never invents completion');}
   if(boundary==='actor')assert.equal(f.requests.filter(item=>item.path.endsWith('/'+original.id)).length,0,'Other actor never verifies the original actor job');
  });
 });

 test(`actual ${action} slow original lookup preserves B while reusing outstanding A or dispatching authorized original A exactly once`,{timeout:15000},async()=>{
  for(const outstanding of [true,false])await fixture(action,'completed',async f=>{
   const originalInput=JSON.parse(f.parent.find(node=>node.type==='textarea').props.value);if(outstanding)f.holdOutstanding();else f.holdEmptyLookup();let pending;await f.parent.act(async()=>{pending=button(f.parent,f.runName).props.onClick();await f.summaryReached.promise;});await inspectB(f);f.summaryGate.resolve();
   if(!outstanding){await f.parent.act(async()=>f.executionReached.promise);f.executionGate.resolve();}await f.parent.act(async()=>pending);
   assert.equal(displayed(f).manifest.id,'original-history-B');assert.equal(f.inspected.at(-1).manifest.id,'original-history-B');assert.equal(f.executions(),outstanding?0:1);assert.equal(f.recorded.length,outstanding?0:1);const original=f.work.computationRuns.at(-1);assert.equal(original.status,outstanding?'reserved':'completed');assert.deepEqual(original.input.input,originalInput);if(outstanding)assert.equal(original.id,'outstanding-original-A');else assert.equal(f.recorded[0][1].manifest.id,original.id);assert.deepEqual(f.errors,[]);const released=f.parent.find(node=>node.type==='button'&&node.props.className==='primary run-solver');assert.equal(label(released),f.runName,'Original lookup completion releases busy independently of readonly inspection');assert.equal(released.props.disabled,true);await f.parent.act(async()=>button(f.parent,'Return to current draft').props.onClick());assert.equal(button(f.parent,f.runName).props.disabled,false);assert.deepEqual(JSON.parse(f.parent.find(node=>node.type==='textarea').props.value),originalInput);
  });
 });
}
