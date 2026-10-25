import test from 'node:test';
import assert from 'node:assert/strict';
import {act,useMemo,useRef,useState} from 'react';
import {initialState,applyAction} from '../shared/model.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createModalSession} from '../shared/modal-session.js';
import {createWorkspaceAnnotationCommands} from '../src/workspace-annotation-commands.js';
import {motifAnnotationSourceKey} from '../shared/motif-annotation-preparation.js';
import {mountedChrome,chromeText,openExactPrecision} from './helpers/mounted-workspace-chrome.js';

// Actual ExactTools + actual command factory + canonical reducer at a controlled
// action/ACK boundary. This is not HTTP, queue, browser or whole-App proof.
async function composed(run,{holdSelection=false,failSelectionOnce=false,mapContiguousPayload}={}){
 const actor='SIMULATED-disjoint-owner',state=applyAction(initialState(),{id:'SIMULATED-seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-disjoint',start:0,sequence:'ACGTACGTACGT'}}),workRef={current:{id:'SIMULATED-disjoint-work',owner:actor,state,initial:state,events:[],revision:0}},statusIdentity={current:{userId:actor}},loadGeneration={current:1},modal=createModalSession('SIMULATED-exact-tools'),intent=createSelectionIntent(),issued=[],errors=[];let current,renderWork,release;
 const accept=(type,payload,operationId)=>{const work=workRef.current,event={id:operationId||'SIMULATED-action-'+(work.revision+1),revision:work.revision+1,type,payload:structuredClone(type==='selection'&&payload.kind!=='interval-set'&&mapContiguousPayload?mapContiguousPayload(payload):payload),userId:actor},next={...work,state:applyAction(work.state,event),events:[...work.events,event],revision:work.revision+1};workRef.current=next;renderWork(next);return event;};
 const action=(type,payload,allowHistorical,navigationGeneration,operationId)=>{issued.push({type,payload:structuredClone(payload)});if(failSelectionOnce&&type==='selection'&&payload.kind==='interval-set'){failSelectionOnce=false;return Promise.reject(new Error('SIMULATED unconfirmed selection response'));}if(holdSelection&&type==='selection'&&payload.kind==='interval-set')return new Promise(resolve=>{release=()=>resolve(accept(type,payload,operationId));});return Promise.resolve(accept(type,payload,operationId));};
 await mountedChrome('ExactTools',{mode:'highlight'},async harness=>{
  await openExactPrecision(harness.env);
  try{await run({...harness,get current(){return current;},intent,issued,errors,workRef,modal,actor,release:async()=>{if(release){const finish=release;release=null;await act(async()=>finish());}}});}
  finally{if(release){const finish=release;release=null;await act(async()=>finish());}}
 },{componentExport:'ExactTools',useProps:props=>{
  const [work,setWork]=useState(workRef.current),[range,rawRange]=useState({start:0,end:1}),[selected,rawSelected]=useState(null),[text,rawText]=useState(''),[mode,rawMode]=useState(props.mode),[boundary,rawBoundary]=useState(null),[lens,setLensOpen]=useState(false),[focus,setFocusToken]=useState(0),[annotation,setAnnotation]=useState(''),[context,setContextMenu]=useState(null),[properties,setPropertiesOpen]=useState(false),[note,setNoteEditor]=useState(null),[notice,setNotice]=useState('');
  const setters=useMemo(()=>({setRange:intent.wrap(rawRange),setSelected:intent.wrap(rawSelected),setEditSequence:intent.wrap(rawText),setInteractionMode:intent.wrap(rawMode),setNumericPinBoundary:intent.wrap(rawBoundary)}),[]),annotationFormIntent=useRef(0),exactScope=useMemo(()=>({}),[]);renderWork=setWork;
  const commands=createWorkspaceAnnotationCommands({historyIndex:null,state:work.state,work,user:{id:actor},activeStrand:'+',interactionMode:mode,preparedNote:'',color:'#66dfb1',range,annotation,annotationFormIntent,shownView:{span:36},socket:{current:null},workRef,statusIdentity,committedDraftAcceptance:{current:{historyIndex:null}},loadGeneration,selectionIntent:intent,exactSelectionScope:exactScope,captureModalSession:()=>modal.capture(),isCurrentModalSession:ticket=>modal.isCurrent(ticket),action,...setters,setPropertiesOpen,setNoteEditor,setNotice,setContextMenu,setLensOpen,setFocusToken,setAnnotation});
  current={commands,range,work,selected,text,mode,boundary,lens,focus,context,properties,note,notice};
  return {state:work.state,range,strand:'+',mode,onSelectIntervals:commands.selectIntervals,onRange:commands.prepareExactRange,onPin:commands.placePin,selectionIntent:intent,selectionScope:exactScope,selectionToken:commands.exactSelectionToken,onAnnotation:payload=>commands.annotateExact(payload,{selectionToken:commands.exactSelectionToken,scope:exactScope,propagateError:true}),onClose:()=>commands.chooseTool('orbit'),onError:error=>{const message=error.message||String(error);errors.push(message);setNotice(message);}};
 }});
}
const button=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)===label);
async function chooseDisjoint(env){const field=env.nativeNodes().find(node=>node.props['aria-label']==='Disjoint selection intervals');await act(async()=>field.props.onChange({target:{value:'1-3, 6-8'}}));await act(async()=>{button(env,'Select disjoint intervals').props.onClick();});}

test('actual acknowledged disjoint selection cannot save the previous contiguous one-base highlight',()=>composed(async f=>{
 await chooseDisjoint(f.env);assert.equal(f.workRef.current.state.selection.kind,'interval-set');assert.deepEqual(f.workRef.current.state.selection.intervals.map(row=>[row.start,row.end]),[[0,3],[5,8]]);assert.deepEqual(f.current.range,{start:0,end:1},'actual disjoint command leaves the old contiguous local range untouched');
 await act(async()=>button(f.env,'Save highlight').props.onClick());assert.deepEqual(f.issued.filter(row=>row.type==='annotation').map(row=>[row.payload.start,row.payload.end]),[],'Save must not substitute the previous contiguous interval for the visible disjoint selection');
 assert.equal(button(f.env,'Save highlight').props.disabled,true);
}));

test('admitted disjoint intent retires the old selection capability before its ACK',()=>composed(async f=>{
 const before=f.intent.capture();await chooseDisjoint(f.env);assert.equal(f.workRef.current.state.selection,null,'held canonical ACK has not changed selection');assert.equal(f.issued[0].payload.kind,'interval-set');assert.equal(f.intent.isCurrent(before),false,'the explicit target choice must retire old callbacks immediately, not only after React or ACK');
},{holdSelection:true}));

test('literal retained Save callback cannot enqueue an annotation while disjoint selection ACK is held',()=>composed(async f=>{
 const old=button(f.env,'Save highlight').props.onClick;await chooseDisjoint(f.env);await act(async()=>old());assert.deepEqual(f.issued.filter(row=>row.type==='annotation').map(row=>[row.payload.start,row.payload.end]),[],'old target must not reach the actual annotation producer while the new selection is pending');
},{holdSelection:true}));

test('current contiguous save and independent source-owned motif annotation remain explicit original workflows',()=>composed(async f=>{
 await act(async()=>button(f.env,'Save highlight').props.onClick());assert.deepEqual(f.issued.filter(row=>row.type==='annotation').map(row=>[row.payload.start,row.payload.end]),[[0,1]]);
 await chooseDisjoint(f.env);const work=f.workRef.current,payload={kind:'highlight',start:4,end:5,label:'SIMULATED independent motif'},expectedOwner={workspaceId:work.id,userId:f.actor,generation:1,historyIndex:null,session:f.modal.capture(),sourceKey:motifAnnotationSourceKey(work.state)};
 await act(async()=>f.current.commands.annotate(payload,{expectedOwner,propagateError:true}));assert.deepEqual(f.issued.filter(row=>row.type==='annotation').map(row=>[row.payload.start,row.payload.end]),[[0,1],[4,5]]);assert.deepEqual(f.errors,[]);
}));

for(const held of [false,true])test(`manual no-p annotation cannot borrow an old range after disjoint intent (${held?'held':'acknowledged'})`,()=>composed(async f=>{
 const old=f.current.commands.annotate;await chooseDisjoint(f.env);await act(async()=>old());assert.deepEqual(f.issued.filter(row=>row.type==='annotation').map(row=>[row.payload.start,row.payload.end]),[],'manual fallback must not dispatch the stale contiguous target');
},{holdSelection:held}));

test('explicit enclosing conversion previews gaps, selects only, and saves separately',()=>composed(async f=>{
 await chooseDisjoint(f.env);const convert=button(f.env,'Use enclosing span (8 bases, includes 2 unselected bases)');assert.ok(convert);assert.equal(f.issued.filter(row=>row.type==='annotation').length,0);
 await act(async()=>convert.props.onClick());assert.equal(f.issued.filter(row=>row.type==='annotation').length,0,'conversion must not use the original drag auto-highlight behavior');assert.equal(f.current.lens,false);assert.deepEqual([f.workRef.current.state.selection.start,f.workRef.current.state.selection.end],[0,8]);assert.equal(button(f.env,'Save highlight').props.disabled,false);
 await act(async()=>button(f.env,'Save highlight').props.onClick());assert.deepEqual(f.issued.filter(row=>row.type==='annotation').map(row=>[row.payload.start,row.payload.end]),[[0,8]]);
}));

test('confirmed current contiguous target recovers an earlier unrecorded unconfirmed choice without an implicit annotation',()=>composed(async f=>{
 await chooseDisjoint(f.env);assert.equal(f.workRef.current.events.length,0,'unconfirmed original has no canonical receipt in this control');assert.equal(button(f.env,'Save highlight').props.disabled,true);assert.equal(f.errors.length,1);
 const last=f.env.nativeNodes().find(node=>node.props['aria-label']==='Selection last base');await act(async()=>last.props.onChange({target:{value:'8'}}));await act(async()=>button(f.env,'Select exact interval').props.onClick());assert.equal(f.issued.filter(row=>row.type==='annotation').length,0);assert.deepEqual([f.workRef.current.state.selection.start,f.workRef.current.state.selection.end],[0,8]);
 assert.equal(button(f.env,'Save highlight').props.disabled,false,'actual confirmed selection must release earlier unconfirmed target fencing without pretending the original request was recorded');
 await act(async()=>button(f.env,'Save highlight').props.onClick());assert.deepEqual(f.issued.filter(row=>row.type==='annotation').map(row=>[row.payload.start,row.payload.end]),[[0,8]]);
},{failSelectionOnce:true}));


for(const [label,mapContiguousPayload]of [['different end',payload=>({...payload,end:6})],['different strand',payload=>({...payload,strand:'-'})],['different boundary',payload=>({...payload,boundary:1})]])test('canonical ACK with '+label+' cannot certify a different requested target',()=>composed(async f=>{
 await chooseDisjoint(f.env);const field=f.env.nativeNodes().find(node=>node.props['aria-label']==='Selection last base');await act(async()=>field.props.onChange({target:{value:'8'}}));await act(async()=>button(f.env,'Select exact interval').props.onClick());assert.equal(f.issued.at(-1).payload.end,8);assert.equal(f.workRef.current.events.length,1);assert.equal(button(f.env,'Save highlight').props.disabled,true,'even internally consistent canonical metadata cannot replace actual requested target identity');assert.equal(f.issued.filter(row=>row.type==='annotation').length,0);
},{failSelectionOnce:true,mapContiguousPayload}));
