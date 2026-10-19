import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createWorkspaceNavigation} from '../src/workspace-navigation.js';
import {initialState,applyAction} from '../shared/model.js';
import {resolveFeatureContext} from '../shared/feature-context.js';
import {createWorkspaceTransport} from '../src/workspace-transport.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),begin=app.indexOf('  async function frameGene()'),end=app.indexOf('  const {selectFeature,',begin);assert.ok(begin>=0&&end>begin);const geneBody=app.slice(begin,end);
function fixture(){
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:'ACGTACGT',source:'SIMULATED',tracks:[]}}),work={id:'A',owner:'u',revision:0,events:[],state},calls=[],gate=deferred(),committed={current:{historyIndex:null}};let selected={id:'live'},range={start:1,end:3};
 const input={work,user:{id:'u'},state,historyIndex:null,selected,range,organisms:[],inspectionDocument:state,workRef:{current:work},statusIdentity:{current:{workspaceId:'A',userId:'u'}},loadGeneration:{current:0},navigationPreviewRef:{current:null},workingTargets:{current:new Map()},viewRef:{current:state.view},viewDirty:{current:false},viewTimer:{current:null},gestureSamples:{current:[]},readCommittedDraftAcceptance:()=>committed.current,refreshList:async()=>{},accept(){},fail:message=>calls.push(['fail',message])};
 for(const key of ['setNavigationPreview','setLocalBrowse','setView','setStream','setHover','setLensOpen','setBusy','setMatches','setSearch','setReplayView','setNotice'])input[key]=value=>calls.push([key,value]);
 input.setSelected=value=>{selected=value;calls.push(['setSelected',value]);};input.setRange=value=>{range=value;calls.push(['setRange',value]);};
 input.action=async(type,payload)=>{calls.push(['action',type,payload]);await gate.promise;const current=input.workRef.current,event={id:'accepted-browse',type,payload,revision:current.revision+1};input.workRef.current={...current,revision:event.revision,events:[...current.events,event],state:applyAction(current.state,event)};return event;};
 const navigation=createWorkspaceNavigation(input);
 const enterReplay=index=>{committed.current.historyIndex=index;selected={id:'historical-'+index,kind:'Annotation',start:1001,end:1003};range={start:1,end:3};return selected;};
 return {input,committed,calls,gate,navigation,enterReplay,get selected(){return selected;},get range(){return range;}};
}

test('actual live browse ACK entering replay preserves newer historical selection/view while canonical accepted event remains',{timeout:30000},async()=>{
 for(const index of [2,3]){const f=fixture(),pending=f.navigation.navigate({genome:'hg38',chrom:'chr2',start:100,end:200}),selected=f.enterReplay(index),view=f.input.viewRef.current,range=f.range,start=f.calls.length;f.gate.resolve();await pending;
  assert.equal(f.selected,selected);assert.equal(f.range,range);assert.equal(f.input.viewRef.current,view);assert.equal(f.input.navigationPreviewRef.current,null,'only owned obsolete preview is retired');assert.equal(f.calls.slice(start).some(call=>['setSelected','setRange','setView','setLocalBrowse'].includes(call[0])),false);assert.equal(f.input.workRef.current.state.browseLocation.chrom,'chr2');assert.equal(f.input.workRef.current.events.length,1);assert.equal(f.input.workRef.current.state.sequence,'ACGTACGT');
 }
});

test('actual pending browse rejection after replay retires preview without mutating historical presentation',{timeout:30000},async()=>{
 const f=fixture(),pending=f.navigation.navigate({genome:'hg38',chrom:'chr2',start:100,end:200}),selected=f.enterReplay(2),view=f.input.viewRef.current,start=f.calls.length;f.gate.reject(Error('Destination unavailable'));assert.equal(await pending,undefined,'obsolete presentation rejection has no current error consumer');
 assert.equal(f.selected,selected);assert.equal(f.input.viewRef.current,view);assert.equal(f.input.navigationPreviewRef.current,null);assert.equal(f.calls.slice(start).some(call=>['setSelected','setRange','setView','setLocalBrowse','fail'].includes(call[0])),false);assert.equal(f.input.workRef.current.events.length,0);
});

test('retained live navigation invocation cannot alter replay and obsolete completion cannot retire newer preview',{timeout:30000},async()=>{
 const stale=fixture();stale.enterReplay(4);const start=stale.calls.length;await stale.navigation.navigate({chrom:'chr2',start:1,end:9});assert.equal(stale.calls.length,start);assert.equal(stale.input.loadGeneration.current,0);
 const f=fixture(),pending=f.navigation.navigate({chrom:'chr2',start:1,end:9});const newer={generation:2,workspaceId:'A',state:f.input.state};f.input.loadGeneration.current=2;f.input.navigationPreviewRef.current=newer;const before=f.calls.length;f.gate.resolve();await pending;assert.equal(f.input.navigationPreviewRef.current,newer);assert.equal(f.calls.slice(before).some(call=>['setNavigationPreview','setBusy','setSelected','setView'].includes(call[0])),false);
});

test('same-generation actor change suppresses late navigation success and rejection presentation',{timeout:30000},async()=>{
 for(const outcome of ['resolve','reject']){const f=fixture(),pending=f.navigation.navigate({chrom:'chr2',start:1,end:9});f.input.statusIdentity.current={workspaceId:'A',userId:'other'};const start=f.calls.length;if(outcome==='reject')f.gate.reject(Error('Old account failure'));else f.gate.resolve();await pending;assert.equal(f.calls.length,start,'obsolete account cannot publish selection, view, busy or errors');}
});

test('actual scientific source-navigation continuation suppresses replay success and rejection UI',{timeout:30000},async()=>{
 const source=await readFile(new URL('../src/workspace-science.js',import.meta.url),'utf8'),start=source.indexOf('  async function focusAnalysisResult('),end=source.indexOf('  function inspectRun(',start);assert.ok(start>=0&&end>start);
 for(const outcome of ['resolve','reject'])for(const replay of [false,true]){
  const f=fixture(),gate=deferred(),calls=[],env={...f.input,readCommittedHistory:()=>f.committed.current.historyIndex,draftPending:false,resolveResultNavigation:()=>({kind:'reference',assembly:'hg38',contig:'chr2',start:100,end:200,intervals:[{start:100,end:200}],unmappedBases:0,reason:'Mapped source'}),navigate:()=>{f.input.loadGeneration.current++;return gate.promise;},activatePanel:value=>calls.push(['panel',value]),setNotice:value=>calls.push(['notice',value]),fail:value=>calls.push(['fail',value])};
  const focus=Function(...Object.keys(env),source.slice(start,end)+'\nreturn focusAnalysisResult;')(...Object.values(env)),pending=focus({},{});if(replay)f.enterReplay(2);if(outcome==='reject')gate.reject(Error('Source unavailable'));else gate.resolve();await pending;
  assert.equal(calls.length,replay?0:outcome==='reject'?1:2);if(!replay&&outcome==='reject')assert.deepEqual(calls,[['fail','Source unavailable']]);
 }
});

test('actual Gene outer rejection remains visible live but cannot surface after committed replay context changes',{timeout:30000},async()=>{
 for(const replay of [false,true]){const f=fixture(),env={...f.input,selected:{kind:'genes',genome:'hg38',chrom:'chr2',start:100,end:200},trackData:{tracks:[]},shownView:f.input.state.view,resolveFeatureContext,navigate:f.navigation.navigate,committedDraftAcceptance:f.committed,updateView:()=>assert.fail('off-chrom Gene must navigate')},frameGene=Function(...Object.keys(env),geneBody+'\nreturn frameGene;')(...Object.values(env)),pending=frameGene();if(replay)f.enterReplay(2);f.gate.reject(Error('Destination unavailable'));await pending;assert.deepEqual(f.calls.filter(call=>call[0]==='fail'),replay?[]:[['fail','Destination unavailable']]);}
});

test('coupled actual navigation and transport accept durable browse ACK without rewriting historical presentation',{timeout:30000},async t=>{
 const f=fixture(),fetchBefore=globalThis.fetch,storageBefore=globalThis.localStorage,gate=deferred(),started=deferred();
 globalThis.localStorage={getItem:()=>null,setItem(){},removeItem(){}};
 globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/workspaces/A/events');const request=JSON.parse(options.body);started.resolve(request);await gate.promise;const current=f.input.workRef.current,event={...request,revision:current.revision+1,userId:'u',time:'2026-10-19T00:00:00Z'};return {ok:true,json:async()=>({revision:event.revision,event})};};
 t.after(()=>{globalThis.fetch=fetchBefore;if(storageBefore===undefined)delete globalThis.localStorage;else globalThis.localStorage=storageBefore;});
 const input={...f.input,readCommittedHistory:()=>f.committed.current.historyIndex,browsingReference:false,submittedActions:{current:createPendingActionIdentities()},queue:{current:Promise.resolve()},recoveryRetry:{current:null},invalidateModalOwner(){}};
 for(const key of ['setRecoveryCount','setFollowing','setPanel','setPropertiesOpen','setAdvancedEditing','setContextMenu','setInteractionMode','setLocalDraft','setWork','setPresentation','setPendingActions','setModal'])input[key]=value=>f.calls.push([key,value]);
 const transport=createWorkspaceTransport(input),navigation=createWorkspaceNavigation({...f.input,...transport}),pending=navigation.navigate({genome:'hg38',chrom:'chr2',start:100,end:200});
 try{await started.promise;const selected=f.enterReplay(2),range=f.range,view=f.input.viewRef.current,start=f.calls.length;gate.resolve();await pending;
  assert.equal(f.input.workRef.current.state.browseLocation.chrom,'chr2');assert.equal(f.input.workRef.current.events.length,1);assert.equal(f.input.workRef.current.state.sequence,'ACGTACGT');assert.equal(f.selected,selected);assert.equal(f.range,range);assert.equal(f.input.viewRef.current,view);
  assert.equal(f.calls.slice(start).some(call=>['setSelected','setRange','setView','setLocalBrowse','fail'].includes(call[0])),false);assert.equal(input.submittedActions.current.pending,0);assert.equal(input.submittedActions.current.size,0);
  const destination={...f.input.workRef.current,id:'B',state:{...f.input.state,view:{...f.input.state.view,center:1004,span:96}}};transport.accept(destination);assert.equal(f.input.workRef.current,destination);assert.equal(f.input.viewRef.current,destination.state.view,'explicit workspace handoff retains destination framing even when prior workspace was replaying');assert.equal(f.calls.at(-1)[0],'setView');
 }finally{gate.resolve();await pending.catch(()=>{});}
});
