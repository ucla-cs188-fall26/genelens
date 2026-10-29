import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {initialState,applyAction} from '../shared/model.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {setWorkspaceToolFields} from '../src/use-workspace-field.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';

let serial=0;
for(const action of ['optimization','research'])test(`actual ${action} empty-state guidance follows retained original lifecycle without opening payload or reading live history`,async()=>{
 const kind=action==='optimization'?'motif':'rare',panel=action==='optimization'?'optimization':'research',input={sequence:'ACGTACGT',pattern:'AC'};
 for(const scenario of ['completed','completed-null','completed-known','failed','cancelled','unknown','busy','first-run','open-result','replay','legacy-live-null','legacy-live-absent','legacy-live-object','legacy-replay-null','legacy-replay-absent']){
  const workspaceId='empty-guidance-'+(++serial),state=applyAction(initialState(),{id:'original-source',type:'load',payload:{genome:'custom',chrom:'original-A',start:0,sequence:input.sequence,tracks:[]}}),requests=[],effects=[];
  const legacy=scenario.startsWith('legacy-'),replay=scenario==='replay'||scenario.startsWith('legacy-replay'),status=legacy||['completed-null','completed-known','open-result','replay'].includes(scenario)?'completed':scenario==='busy'?'running':scenario;
  const original=await createAnalysisRun({module:kind,input,state:action==='optimization'?state:null,scope:action==='optimization'?'sequence':'scenario',workspaceId});
  const manifest=scenario==='first-run'?null:finishAnalysisRun(original,status,{...(scenario==='completed-known'?{output:{status:'completed',marker:'retained-but-not-open'}}:{}),...(scenario==='completed-null'?{output:null}:{}),...(['failed','cancelled'].includes(scenario)?{error:'Original retained '+scenario}:{} )});
  const result=scenario==='open-result'?{status:'completed',metrics:{},marker:'already-open'}:null;
  activateWorkspaceFieldActor('actor');
  setWorkspaceToolFields(workspaceId,panel,kind,{input:JSON.stringify(input),result,resultInput:input,runManifest:scenario==='busy'?null:manifest},workspaceFieldStore.actorVersion());
  workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,panel,'kind',kind),kind);
  if(action==='optimization')workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,panel,'ownership:'+kind,{}),{$dataset:'user-supplied'});
  // Canonical model actions explicitly admit absent/null legacy output. Replay
  // derives the same accepted record rather than inventing a result to render.
  const legacyOutput=scenario.endsWith('object')?{metrics:{observed:1}}:null;
  const panelState=replay||legacy||scenario==='completed-null'?applyAction(state,{id:'saved-original',type:action==='optimization'?'analysis':'research',payload:{kind,input,...(scenario.endsWith('absent')?{}:{result:legacyOutput}),...(legacy?{}:{manifest})}}):state;
  const props={workspaceId,workspaceRevision:1,historyToken:{eventCount:1,headEventId:'original-source'},state:panelState,annotationUserId:'actor',actorId:'actor',readOnly:replay,replayRevision:1,onError:message=>assert.fail(message),onRecord:()=>effects.push('record'),onInspectRun:()=>effects.push('inspect'),onInputIntent:()=>effects.push('input-intent')};
  let release,reached,pending;
  const held=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{reached=resolve;});
  const services={realWorkspaceFields:true,api:async(path,body)=>{requests.push({path,body});if(scenario==='busy'&&path.endsWith('/computation-policies'))return {runs:[]};if(scenario==='busy'&&body&&(path.startsWith('/optimize/')||path.includes('/research/'))){reached();await held;return {status:'completed',matches:[],metrics:{}};}assert.equal(action,'research');assert.equal(path,'/research/artifacts');return [];},workspaceJobs:{async refresh(){effects.push('refresh');}},useWorkspaceJobs:()=>({computations:[],monitoringPaused:false})};
  await mountedProviderUI(action==='optimization'?'OptimizationPanel.jsx':'ResearchPanel.jsx',props,services,async f=>{
   if(scenario==='busy'){
    const run=f.find(node=>node.type==='button'&&text(node).replace(/\s+/g,' ').trim()===(action==='optimization'?'Run optimization':'Run research model'));assert.ok(run);assert.equal(run.props.disabled,false);
    await f.act(async()=>{pending=run.props.onClick();await started;});
    assert.equal(requests.filter(request=>request.body).length,1,'Running presentation comes from one actual explicit held Run');
   }
   const guidanceStart={effects:effects.length,requests:requests.length};
   try{
   const empty=f.find(node=>node.props.className==='empty-solution'),content=text(empty);
   if(scenario==='open-result'){assert.equal(empty,undefined);assert.ok(f.find(node=>node.type==='button'&&node.props['aria-label']===(action==='optimization'?'Export solution':'Export research result')));}
   else if(scenario==='busy')assert.match(content,action==='optimization'?/Finding a solution/:/Computing the experiment/);
   else if(scenario==='first-run')assert.match(content,action==='optimization'?/Ready when you are/:/Ready to test a hypothesis/);
   else if(replay){if(!legacy)assert.match(content,/Historical run completed/);assert.doesNotMatch(content,/Durable computation history|Inspect recorded output|Inspect recorded status/);}
   else if(scenario==='unknown'){assert.match(content,/Original outcome unresolved/);assert.match(content,/same identity/);assert.match(content,/Resume monitoring/);assert.match(content,/Refresh recorded status/);}
   else if(['failed','cancelled'].includes(scenario)){assert.match(content,new RegExp('Original run '+scenario));assert.match(content,/Inspect recorded status/);assert.doesNotMatch(content,/Inspect recorded output/);}
   else{assert.match(content,/Original run completed/);assert.match(content,/Inspect recorded output/);assert.match(content,scenario==='completed-known'?/includes an output snapshot/:/availability is not known/);}
   if(!replay&&!['open-result','busy','first-run'].includes(scenario))assert.doesNotMatch(content,/Ready when you are|Ready to test a hypothesis/);
   if(!replay)assert.equal(f.find(node=>node.type==='textarea').props.value,JSON.stringify(input));
   if(legacy){const saved=f.find(node=>node.type==='div'&&node.props.className==='saved-analyses'),record=panelState[action==='optimization'?'analyses':'researchRuns'][0];assert.match(text(saved),/Status unavailable/);assert.doesNotMatch(text(saved),/Output unavailable/);assert.deepEqual(record.input,input);assert.deepEqual(record.result,scenario.endsWith('absent')?undefined:legacyOutput);assert.equal(Object.hasOwn(record,'result'),!scenario.endsWith('absent'));}
   if(scenario==='completed-null'||scenario==='replay'){const saved=f.find(node=>node.type==='div'&&node.props.className==='saved-analyses');assert.match(text(saved),/completed/);assert.doesNotMatch(text(saved),/Status unavailable/);}
   assert.deepEqual(effects.slice(guidanceStart.effects),[],'Guidance must not select, focus, fetch, refresh, execute or mutate inputs');assert.equal(requests.slice(guidanceStart.requests).filter(request=>request.path.includes('/computation-')||request.body).length,0);
   if(scenario!=='busy'){assert.deepEqual(effects,[]);assert.equal(requests.filter(request=>request.path.includes('/computation-')||request.body).length,0);}
   }finally{release();if(pending)await f.act(async()=>pending);}
  });
 }
});
