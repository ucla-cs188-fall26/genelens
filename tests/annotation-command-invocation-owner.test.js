import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {useMemo} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createWorkspaceAnnotationCommands} from '../src/workspace-annotation-commands.js';
import {createWorkspaceTransport} from '../src/workspace-transport.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';
import {initialState,applyAction} from '../shared/model.js';
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),tools=await readFile(new URL('../src/ExactTools.jsx',import.meta.url),'utf8');
function attribute(source,name,from=0){
 const marker=name+'={',start=source.indexOf(marker,from);assert.ok(start>=0,marker);let depth=1,quote=null,index=start+marker.length;const begin=index;
 for(;index<source.length;index++){const char=source[index];if(quote){if(char==='\\'){index++;continue;}if(char===quote)quote=null;continue;}if(['"',"'",'`'].includes(char)){quote=char;continue;}if(char==='{')depth++;if(char==='}'&&!--depth)break;}
 assert.equal(depth,0);return source.slice(begin,index);
}
const ownerExpression=app.match(/const scientificTaskOwner=([^;]+);/)?.[1];assert.ok(ownerExpression);
const actualScientificOwner=Function('useMemo','user','work','historyIndex','authIdentity','loadGeneration','return ('+ownerExpression+');');
function exactCallbacks(commands,scientificTaskOwner,selectionIntent){
 const from=app.indexOf('<ExactTools');assert.ok(from>=0);
 const names=['selectRange','prepareExactRange','placePin','annotate','annotateExact','selectIntervals','reconcileExactSelections','exactSelectionToken','scientificTaskOwner','selectionIntent'],values=names.map(name=>name==='scientificTaskOwner'?scientificTaskOwner:name==='selectionIntent'?selectionIntent:commands[name]);
 return Object.fromEntries(['onRange','onAnnotation','onPin','onSelectIntervals','onReconcileSelection','selectionToken','selectionScope','selectionIntent'].map(name=>[name,Function(...names,'return ('+attribute(app,name,from)+');')(...values)]));
}
async function fixture(run){
 const priorFetch=globalThis.fetch,priorStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),priorDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
 const stored=new Map();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{get length(){return stored.size;},key:index=>[...stored.keys()][index]??null,getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,String(value)),removeItem:key=>stored.delete(key)}});Object.defineProperty(globalThis,'document',{configurable:true,value:{activeElement:{}}});
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'source-A',start:100,sequence:'ACGTACGT',source:'SIMULATED'}});
 const work={id:'annotation-owned-A',owner:'annotation-user',roles:{},state,initial:state,revision:0,events:[]},workRef={current:work},statusIdentity={current:{workspaceId:work.id,userId:'annotation-user'}},loadGeneration={current:1},committedDraftAcceptance={current:{historyIndex:null}},requests=[],ui=[],cursor=[],lifetime={current:{}},captured=lifetime.current,no=()=>{};
 const transportInput={user:{id:'annotation-user'},historyIndex:null,readCommittedHistory:()=>committedDraftAcceptance.current.historyIndex,browsingReference:false,workRef,statusIdentity,workingTargets:{current:new Map()},loadGeneration,navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},viewDirty:{current:false},viewRef:{current:state.view},submittedActions:{current:createPendingActionIdentities()},queue:{current:Promise.resolve()},recoveryRetry:{current:null}};
 for(const key of ['invalidateModalOwner','setRange','setLensOpen','setSelected','setRecoveryCount','setNavigationPreview','setLocalBrowse','setFollowing','setStream','setPanel','setHover','setPropertiesOpen','setAdvancedEditing','setContextMenu','setInteractionMode','setLocalDraft','setWork','setView','setPresentation','setPendingActions','setModal','fail'])transportInput[key]=no;
 globalThis.fetch=async(url,options)=>{const request=JSON.parse(options.body);requests.push({url,request});const current=workRef.current,event={...request,revision:current.revision+1,userId:'annotation-user',time:1};return {ok:true,json:async()=>({event,workspace:{...current,state:applyAction(current.state,event),revision:event.revision,events:[...current.events,event]}})};};
 const transport=createWorkspaceTransport(transportInput),intent=createSelectionIntent(),input={historyIndex:null,state,work,user:transportInput.user,activeStrand:'+',interactionMode:'highlight',preparedNote:'Prepared',color:'#123456',range:{start:1,end:3},annotation:'Original manual',annotationFormIntent:{current:0},shownView:{span:36},socket:{current:{readyState:1,send:value=>cursor.push(JSON.parse(value))}},workRef,statusIdentity,committedDraftAcceptance,loadGeneration,selectionIntent:intent,captureModalSession:()=>1,isCurrentModalSession:value=>value===1,action:transport.action,isCurrentInteraction:()=>lifetime.current===captured};
 for(const key of ['setSelected','setPropertiesOpen','setRange','setEditSequence','setNoteEditor','setNotice','setNumericPinBoundary','setInteractionMode','setContextMenu','setLensOpen','setFocusToken','setAnnotation'])input[key]=value=>ui.push([key,value]);
 let commands;const authIdentity={current:{phase:'verified',userId:input.user.id}};
 try{await mountedChrome('ExactTools',{},async({env})=>{
  const buttons=env.nativeNodes().filter(node=>node.tag==='button'),range=buttons.filter(node=>chromeText(node)==='Select exact interval'),annotation=buttons.filter(node=>chromeText(node)==='Save highlight');assert.equal(range.length,1);assert.equal(annotation.length,1);
  await run({input,commands,exact:{range:range[0].props.onClick,annotation:annotation[0].props.onClick},requests,ui,cursor,lifetime,workRef,state,work,async drain(){await transportInput.queue.current.catch(()=>{});}});
 },{componentExport:'ExactTools',useProps:()=>{const owner=actualScientificOwner(useMemo,input.user,input.work,input.historyIndex,authIdentity,loadGeneration);commands=createWorkspaceAnnotationCommands({...input,exactSelectionScope:owner});return {state:input.state,range:input.range,strand:input.activeStrand,mode:input.interactionMode,color:input.color,noteText:'Original exact note',onError:error=>{throw error;},...exactCallbacks(commands,owner,intent)};}});}finally{await transportInput.queue.current.catch(()=>{});globalThis.fetch=priorFetch;if(priorStorage)Object.defineProperty(globalThis,'localStorage',priorStorage);else delete globalThis.localStorage;if(priorDocument)Object.defineProperty(globalThis,'document',priorDocument);else delete globalThis.document;}
}

test('actual retained exact interval/manual/pin callbacks cannot issue to B before rerender',{timeout:30000},()=>fixture(async f=>{
 f.workRef.current={...f.work,id:'annotation-owned-B'};
 f.exact.range();await f.commands.annotate();await f.commands.placePin({offset:2});f.commands.selectIntervals([{start:1,end:3}]);await assert.rejects(f.exact.annotation(),error=>{assert.equal(error.message,'The exact selection is separate, pending, unconfirmed or changed. Choose and confirm one contiguous interval before saving.');return true;});await f.drain();
 assert.deepEqual(f.requests,[]);assert.deepEqual(f.ui,[]);assert.deepEqual(f.cursor,[]);
}));

test('source replacement/history ABA retires range and annotation callbacks before UI or HTTP',{timeout:30000},async()=>{
 for(const change of ['same-ID-load','history-ABA'])await fixture(async f=>{
  if(change==='same-ID-load')f.workRef.current={...f.work,state:applyAction(f.state,{id:'replacement',type:'load',payload:{genome:'custom',chrom:'source-new',start:300,sequence:'TTTTTTTT',source:'SIMULATED'}})};
  else{f.input.committedDraftAcceptance.current.historyIndex=1;f.lifetime.current={};f.input.committedDraftAcceptance.current.historyIndex=null;}
  f.commands.selectRange({start:1,end:3},false);f.exact.range();await f.commands.annotate();await f.commands.placePin({offset:2});await f.drain();
  assert.equal(f.commands.selectFeature({genome:'custom',chrom:'source-A',start:101,end:103,name:'Old feature'}),false);await f.drain();
  assert.deepEqual(f.requests,[],change);assert.deepEqual(f.ui,[],change);assert.deepEqual(f.cursor,[],change);
 });
});

test('current actual ExactTools to App to command to transport saves original payload once',{timeout:30000},()=>fixture(async f=>{
 await f.exact.annotation();await f.drain();assert.equal(f.requests.length,1);assert.equal(f.requests[0].url,'/api/workspaces/annotation-owned-A/events');assert.deepEqual(f.requests[0].request.payload,{start:1,end:3,label:'Original exact note',kind:'highlight',color:'#123456',strand:'+'});assert.equal(f.workRef.current.state.annotations.length,1);assert.equal(f.workRef.current.state.sequence,f.state.sequence);
}));

test('reference inspection stays absolute and cannot become a working range or project annotation',{timeout:30000},()=>fixture(async f=>{
 const displayed={...f.state,genome:'hg19',chrom:'chr2',start:900,sequence:'',browsingReference:true};f.input.state=displayed;
 const commands=createWorkspaceAnnotationCommands(f.input);commands.selectRange({start:1,end:3},true);await commands.annotate();assert.deepEqual(f.ui,[]);assert.deepEqual(f.requests,[]);
 commands.selectFeature({kind:'genes',genome:'hg19',chrom:'chr2',start:902,end:906,name:'Reference B'});await f.drain();
 assert.equal(f.requests.length,1);assert.equal(f.requests[0].request.type,'selection');assert.deepEqual(f.requests[0].request.payload.sourceContext,{domain:'reference',genome:'hg19',chrom:'chr2',start:902,end:906,sourceVersion:null,inspectionOnly:true});assert.equal(f.ui.some(([key])=>key==='setRange'||key==='setEditSequence'),false);assert.equal(f.workRef.current.state.sequence,f.state.sequence);assert.equal(f.workRef.current.state.annotations.length,0);
}));

test('current viewer can inspect local range but cannot persist, annotate, pin or publish presence',{timeout:30000},()=>fixture(async f=>{
 const viewer={...f.work,owner:'other',roles:{'annotation-user':'viewer'}};f.workRef.current=viewer;f.input.work=viewer;
 const commands=createWorkspaceAnnotationCommands(f.input);commands.selectRange({start:1,end:3},false);commands.selectRange({start:1,end:3},true);await commands.annotate();await commands.placePin({offset:2});commands.selectIntervals([{start:1,end:3}]);await f.drain();
 assert.ok(f.ui.some(([key])=>key==='setRange'));assert.ok(f.ui.some(([key])=>key==='setEditSequence'));assert.deepEqual(f.requests,[]);assert.deepEqual(f.cursor,[]);assert.equal(f.workRef.current.state.sequence,f.state.sequence);
}));
