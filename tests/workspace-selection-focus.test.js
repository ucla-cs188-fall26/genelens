import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {captureWorkingTarget,resolveWorkingTarget} from '../shared/working-target.js';
import {createWorkspaceAnnotationCommands} from '../src/workspace-annotation-commands.js';
import {createSelectionFocusCommand} from '../src/workspace-selection-focus.js';
import {createEvidenceRecordCommands} from '../src/workspace-evidence-record-commands.js';
import {createAutomaticResultCommands} from '../src/workspace-automatic-result-commands.js';
import {savedAnnotationCard} from '../src/saved-annotation-card.js';
import {markAnnotationInspection} from '../shared/annotation-inspection.js';
import {runAutomaticAnalysis,prepareAnalysisDraft} from '../shared/automatic-analysis.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {createWorkspaceTransport} from '../src/workspace-transport.js';
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const focusBody=app.slice(app.indexOf('  async function focusSceneRecord('),app.indexOf('  function showInspectedProject('));
const readerBody=app.slice(app.indexOf('  function readSceneCardContext(){'),app.indexOf('  async function focusSceneRecord('));
const automaticSource=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8'),selectExpression=automaticSource.split('\n').find(line=>line.includes('const select=(item,kind,')).trim().replace(/^const select=/,'').replace(/;$/,'');
const draftSource=await readFile(new URL('../src/workspace-editor-controller.js',import.meta.url),'utf8'),contextStart=draftSource.indexOf('export function useAutomaticDraftContext('),contextEnd=draftSource.indexOf('\nexport function ',contextStart+1);
const publishContext=Function('useLayoutEffect','declaredSourceVersion','return ('+draftSource.slice(contextStart,contextEnd).replace('export function','function')+');')(effect=>effect(),declaredSourceVersion);
function fixture(){
 const load={id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:'GAATTC'+'A'.repeat(24),source:'SIMULATED'}},state=applyAction(initialState(),load),work={id:'w',owner:'u',roles:{},initial:initialState(),state,revision:1,events:[load]};
 const workRef={current:work},statusIdentity={current:{userId:'u'}},loadGeneration={current:0},committedDraftAcceptance={current:{historyIndex:null}},life={},sceneCardContext={workspaceId:'w',userId:'u',historyIndex:null,generation:0,documentState:state,headState:state},calls=[];
 const readerEnv={sceneCardContext,committedSceneCardContext:{current:sceneCardContext},authIdentity:{current:{phase:'verified'}},workRef,statusIdentity,committedDraftAcceptance,loadGeneration},names=Object.keys(readerEnv),readSceneCardContext=Function(...names,readerBody+';return readSceneCardContext;')(...names.map(name=>readerEnv[name]));
 const f={work,workRef,state,displayState:state,statusIdentity,loadGeneration,committedDraftAcceptance,readerEnv,sceneCardContext,calls,workingTargets:{current:new Map()},selected:null,range:{start:2,end:6},context:null};
 const record=type=>(...args)=>calls.push([type,...args]);
 f.make=()=>{
  const common={work:f.work,user:{id:'u'},historyIndex:null,documentState:f.work.state,displayState:f.displayState,workingStrand:'-',workRef,statusIdentity,loadGeneration,readCommittedHistory:()=>committedDraftAcceptance.current.historyIndex,readSceneCardContext,isCurrentInteraction:()=>readerEnv.committedSceneCardContext.current===sceneCardContext,frameWorkingDNA:record('working'),updateView:record('view'),navigate:record('navigate'),fail:record('error'),setSelected:record('selection'),setPropertiesOpen:record('properties')};
  const evidenceRecordCommands=createEvidenceRecordCommands(common),automaticResultCommands=createAutomaticResultCommands({...common,readAutomaticContext:()=>f.context});
  const env={readSceneCardContext,savedAnnotationCard,workRef,committedDraftAcceptance,inspectionDocument:f.work.state,fail:common.fail,evidenceRecordCommands},keys=Object.keys(env),focusSceneRecord=Function(...keys,focusBody+';return focusSceneRecord;')(...keys.map(key=>env[key]));
  return createSelectionFocusCommand({...common,selected:f.selected,range:f.range,workingTargets:f.workingTargets,evidenceRecordCommands,automaticResultCommands,focusSceneRecord});
 };
 f.native=(range=f.range)=>{
  const noop=()=>{},input={historyIndex:null,state:f.work.state,work:f.work,user:{id:'u'},activeStrand:'-',interactionMode:'orbit',range,shownView:{span:1000},workRef,statusIdentity,committedDraftAcceptance,loadGeneration,annotationFormIntent:{current:0},selectionIntent:{capture:()=>({}),submit:(_r,_context,apply)=>apply()},captureModalSession:()=>1,setSelected:value=>{f.selected=typeof value==='function'?value(f.selected):value;},setRange:value=>{f.range=typeof value==='function'?value(f.range):value;},setEditSequence:noop};
  createWorkspaceAnnotationCommands(input).selectRange(range,false);assert.equal(f.selected.kind,'Selection');
 };
 f.browse=()=>{f.workingTargets.current.set('w',captureWorkingTarget(f.work,'u',f.selected,f.range,{strand:'-'}));f.displayState={...f.work.state,chrom:'chr2',start:1000,browsingReference:true};};
 f.replace=event=>{f.work={...f.work,state:applyAction(f.work.state,event),revision:f.work.revision+1,events:[...f.work.events,event]};workRef.current=f.work;sceneCardContext.documentState=f.work.state;sceneCardContext.headState=f.work.state;};
 return f;
}

test('F frames source-verified native A selection or boundary while B remains separately browsed, including mapped edits',()=>{
 for(const boundary of [false,true]){
  const f=fixture();f.native(boundary?{start:4,end:4}:{start:2,end:6});f.browse();f.make()();assert.deepEqual(f.calls,[['working',{center:104,span:36,strand:'-',sceneLevel:'sequence',geneView:false,camera:null},{restoreTarget:false}]]);assert.equal(f.displayState.chrom,'chr2');assert.equal(f.range.end-f.range.start,boundary?0:4);
  f.calls.length=0;f.replace({id:'insert',type:'edit',payload:{start:0,end:0,sequence:'TT'}});f.make()();assert.equal(f.calls[0][0],'working');assert.equal(f.calls[0][1].center,106,'Retained typed target maps through the actual edit rather than interpreting B or rejecting its original source token');
 }
});
test('genuine reference B records and reference ranges never fall back to retained A offsets',()=>{
 const f=fixture();f.native();f.browse();
 for(const record of [{kind:'Gene',domain:'reference',genome:'hg38',chrom:'chr2',start:1010,end:1020},{kind:'Reference selection',genome:'hg38',chrom:'chr2',start:1012,end:1018,anchor:{domain:'reference',assembly:'hg38',contig:'chr2',start:1012,end:1018}},{kind:'Base pair',genome:'hg38',chrom:'chr2',start:1014,end:1015,anchor:{domain:'reference',assembly:'hg38',contig:'chr2',start:1014,end:1015}}]){
  f.selected=record;f.calls.length=0;f.make()();assert.equal(f.calls[0][0],'view');assert.equal(f.calls[0][1].center,(record.start+record.end)/2);assert.equal(f.calls.length,1);
 }
 f.selected={kind:'Gene',domain:'reference',genome:'hg19',chrom:'chr2',start:1010,end:1020};f.calls.length=0;f.make()();assert.deepEqual(f.calls.map(c=>c[0]),['error']);
 f.selected={kind:'Selection',start:102,end:106,selectionSource:'foreign source with coincident coordinates'};f.calls.length=0;f.make()();assert.deepEqual(f.calls.map(c=>c[0]),['error']);
 f.selected={kind:'Gene',domain:'project',genome:'hg38',chrom:'chr1',start:108,end:112};f.calls.length=0;f.make()();assert.equal(f.calls[0][0],'working');assert.equal(f.calls[0][1].center,110);assert.equal(f.calls.length,1);
});
test('F saved annotation framing resolves canonical moved project targets and exact boundaries rather than stale picked coordinates',async()=>{
 for(const boundary of [false,true]){
  const f=fixture();f.replace({id:'annotation',type:'annotation',payload:{kind:boundary?'pin':'highlight',start:2,end:boundary?2:6}});const picked=markAnnotationInspection({...f.work.state.annotations[0],kind:'Annotation',start:102,end:boundary?102:106},'w');
  f.replace({id:'move',type:'updateAnnotation',payload:{id:'annotation',anchor:boundary?{kind:'boundary',boundary:5}:{kind:'interval',start:5,end:9}}});f.selected=picked;f.displayState={...f.work.state,chrom:'chr2',start:1000,browsingReference:true};await f.make()();assert.equal(f.calls[0][0],'working');assert.equal(f.calls[0][1].center,boundary?105:107);assert.equal(f.calls.length,1);
  f.calls.length=0;f.replace({id:'remove',type:'removeAnnotation',payload:{id:'annotation'}});await f.make()();assert.deepEqual(f.calls.map(c=>c[0]),['error']);
 }
 const f=fixture();f.replace({id:'reference',type:'annotation',payload:{kind:'highlight',anchor:{domain:'reference',kind:'interval',assembly:'hg38',contig:'chr2',start:1010,end:1020}}});f.selected=markAnnotationInspection(f.work.state.annotations[0],'w');f.displayState={...f.work.state,chrom:'chr2',start:1000,browsingReference:true};await f.make()();assert.equal(f.calls[0][0],'view');assert.equal(f.calls[0][1].center,1015);assert.equal(f.calls.length,1);
});
test('F automatic results reuse actual producer provenance and draft refusal without reselecting or opening properties',()=>{
 for(const draft of [false,true]){
  const f=fixture(),input=draft?{...f.state,...prepareAnalysisDraft(f.state,null,{start:0,end:0,sequence:'TT'},'draft')}:f.state,result=runAutomaticAnalysis({owner:'w',state:input,domain:'project',settings:{motifs:true,collection:'restriction-v1'}}),ref={current:null};
  publishContext({work:f.work,historyIndex:null,browsingOutsideProject:false,sourceData:input,draftPending:draft,localDraft:draft?input:null,automaticPublicationContext:ref,automaticPublisher:{reconcileContext(){}}});f.context=ref.current;
  const select=Function('onSelect','state','domain','result','owner','return ('+selectExpression+');')(feature=>{f.selected=feature;},input,'project',result,'w');select(result.motifs.hits[0],'Motif prediction');assert.equal(f.selected.localAnalysis,true);f.make()();assert.deepEqual(f.calls.map(c=>c[0]),[draft?'error':'working']);if(draft)assert.match(f.calls[0][1],/unsaved sequence draft/);
 }
});
test('same-source native caret remains zero length and foreign tokens or retired canonical ownership cannot frame',()=>{
 const f=fixture();f.native({start:4,end:4});f.make()();assert.equal(f.calls[0][1].center,104);assert.equal(f.calls[0][1].span,36);assert.deepEqual(f.range,{start:4,end:4});
 f.calls.length=0;const valid=f.selected;f.selected={...valid,selectionSource:'foreign'};f.make()();assert.deepEqual(f.calls.map(c=>c[0]),['error']);f.selected=valid;
 for(const retire of [()=>{f.statusIdentity.current.userId='other';},()=>{f.loadGeneration.current++;},()=>{f.committedDraftAcceptance.current.historyIndex=2;},()=>{f.readerEnv.committedSceneCardContext.current={...f.sceneCardContext};},()=>{f.workRef.current={...f.work,state:{...f.work.state}};}]){
  f.calls.length=0;const command=f.make();retire();command();assert.deepEqual(f.calls,[]);f.statusIdentity.current.userId='u';f.loadGeneration.current=0;f.committedDraftAcceptance.current.historyIndex=null;f.readerEnv.committedSceneCardContext.current=f.sceneCardContext;f.workRef.current=f.work;
 }
});
test('same-source native F maps actual remote transport range changes through the recorded revision and rejects broken historical authority',()=>{
 const previous=globalThis.localStorage,storage=new Map();globalThis.localStorage={get length(){return storage.size;},key:index=>[...storage.keys()][index]??null,getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(String(key),String(value)),removeItem:key=>storage.delete(key)};
 try{
  for(const edit of [{start:0,end:0,sequence:'TT'},{start:0,end:1,sequence:''}])for(const boundary of [false,true]){
   const f=fixture();f.native(boundary?{start:4,end:4}:{start:2,end:6});const picked=structuredClone(f.selected),event={id:'remote',userId:'other',type:'edit',payload:edit},next={...f.work,state:applyAction(f.work.state,event),revision:2,events:[...f.work.events,event]};
   const noop=()=>{},transport=createWorkspaceTransport({user:{id:'u'},historyIndex:null,readCommittedHistory:()=>null,workRef:f.workRef,statusIdentity:f.statusIdentity,workingTargets:f.workingTargets,viewDirty:{current:false},viewRef:{current:f.state.view},navigationPreviewRef:{current:null},gestureSamples:{current:[]},setRange:value=>{f.range=typeof value==='function'?value(f.range):value;},setLensOpen:noop,setSelected:value=>{f.selected=value;},setRecoveryCount:noop,setLocalDraft:noop,setWork:value=>{f.work=value;},setView:noop,fail:message=>assert.fail(message)});
   transport.accept(next);f.sceneCardContext.documentState=next.state;f.sceneCardContext.headState=next.state;assert.deepEqual(f.selected,picked,'Actual transport retains selected record while mapping range');f.make()();assert.equal(f.calls[0][0],'working');assert.equal(f.calls[0][1].center,104+edit.sequence.length-(edit.end-edit.start));assert.equal(f.calls[0][1].strand,'-');assert.equal(f.range.end-f.range.start,boundary?0:4);
   for(const [index,value] of [[0,'foreign workspace'],[1,'foreign actor'],[2,'hg19'],[5,'foreign revision'],[7,0],[8,'wrong head']]){
    const token=JSON.parse(picked.selectionSource);token[index]=value;f.selected={...picked,selectionSource:JSON.stringify(token)};f.calls.length=0;f.make()();assert.deepEqual(f.calls.map(c=>c[0]),['error']);
   }
  }
  for(const {label,edit,range} of [{label:'entire original interval deleted',edit:{start:2,end:6,sequence:''},range:{start:2,end:2}},{label:'unequal interior replacement leaves disjoint surviving identities',edit:{start:3,end:4,sequence:'TT'},range:{start:2,end:7}}]){
   const f=fixture();f.native();const original=captureWorkingTarget(f.work,'u',f.selected,f.range,{strand:'-'});f.replace({id:'ambiguous-edit',userId:'other',type:'edit',payload:edit});f.range=range;assert.equal(resolveWorkingTarget(original,f.work,'u').status,'unavailable',label);f.make()();assert.deepEqual(f.calls.map(c=>c[0]),['error'],label);
  }
  const insertion=fixture();insertion.native();const original=captureWorkingTarget(insertion.work,'u',insertion.selected,insertion.range,{strand:'-'});insertion.replace({id:'interior',userId:'other',type:'edit',payload:{start:4,end:4,sequence:'TT'}});insertion.range={start:2,end:8};const expanded=resolveWorkingTarget(original,insertion.work,'u');assert.equal(expanded.status,'available','Pure interior insertion deliberately joins the selected identities');assert.deepEqual(expanded.range,{start:2,end:8});assert.ok(expanded.selection.segments.some(segment=>segment.id==='interior:insert'&&segment.length===2));insertion.make()();assert.deepEqual(insertion.calls,[['working',{center:105,span:36,strand:'-',sceneLevel:'sequence',geneView:false,camera:null},{restoreTarget:false}]]);
  const unchanged=fixture();unchanged.native();unchanged.replace({id:'pan',type:'view',payload:{center:120}});delete unchanged.work.initial;unchanged.make()();assert.equal(unchanged.calls[0][0],'working');assert.equal(unchanged.calls[0][1].center,104,'Non-DNA event suffix uses verified current source without historical replay');
 }finally{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
test('App F integration defers late command initialization and native source token comes from the actual selection producer',()=>{
 assert.match(app,/onFrameSelection:\(\)=>frameSelection\(\)/);assert.match(app,/const frameSelection=createSelectionFocusCommand\(/);assert.ok(app.indexOf('useWorkspaceKeyboard({')<app.indexOf('const frameSelection=createSelectionFocusCommand('));
 const f=fixture();f.native();assert.deepEqual(JSON.parse(f.selected.selectionSource),['w','u','hg38','chr1',100,f.state.sequenceRevision.id,declaredSourceVersion(f.state),1,'load']);
});
