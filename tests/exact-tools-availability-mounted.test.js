import test from 'node:test';
import assert from 'node:assert/strict';
import {act,useMemo,useState,useRef} from 'react';
import {initialState,applyAction} from '../shared/model.js';
import {exactToolAvailability} from '../shared/exact-tool-availability.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createWorkspaceAnnotationCommands} from '../src/workspace-annotation-commands.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

async function panel(run,{viewer=false,mode='highlight',historyIndex=null,availabilityPatch}={}){
 const actor='SIMULATED-availability-A',state=applyAction(initialState(),{id:'SIMULATED-seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-exact-permissions',start:0,sequence:'ACGTACGTACGT'}}),workRef={current:{id:'SIMULATED-permission-work',owner:viewer?'other':actor,roles:viewer?{[actor]:'viewer'}:{},state}},intent=createSelectionIntent(),scope={},actions=[],errors=[];let current;
 await mountedChrome('ExactTools',{mode,historyIndex,availabilityPatch},async harness=>run({...harness,workRef,actions,errors,get current(){return current;}}),{componentExport:'ExactTools',useProps:props=>{
  const [range,rawRange]=useState({start:0,end:1}),[selected,rawSelected]=useState(null),[editText,rawText]=useState(''),[mode,rawMode]=useState(props.mode),[boundary,rawBoundary]=useState(null),[lens,setLensOpen]=useState(false),[focus,setFocusToken]=useState(0),[context,setContextMenu]=useState(null),[properties,setPropertiesOpen]=useState(false),[note,setNoteEditor]=useState(null),[notice,setNotice]=useState(''),[annotation,setAnnotation]=useState('');
  const setters=useMemo(()=>({setRange:intent.wrap(rawRange),setSelected:intent.wrap(rawSelected),setEditSequence:intent.wrap(rawText),setInteractionMode:intent.wrap(rawMode),setNumericPinBoundary:intent.wrap(rawBoundary)}),[]),formIntent=useRef(0),work=workRef.current,isViewer=work.owner!==actor&&work.roles?.[actor]==='viewer';
  const commands=createWorkspaceAnnotationCommands({historyIndex:props.historyIndex,state:work.state,work,user:{id:actor},activeStrand:'+',interactionMode:mode,preparedNote:'',color:'#123456',range,annotation,annotationFormIntent:formIntent,shownView:{span:36},socket:{current:null},workRef,statusIdentity:{current:{userId:actor}},committedDraftAcceptance:{current:{historyIndex:props.historyIndex}},loadGeneration:{current:1},selectionIntent:intent,exactSelectionScope:scope,captureModalSession:()=>scope,isCurrentModalSession:ticket=>ticket===scope,action:async(type,payload)=>{actions.push({type,payload});return {id:'SIMULATED-action',type,payload};},...setters,setPropertiesOpen,setNoteEditor,setNotice,setContextMenu,setLensOpen,setFocusToken,setAnnotation});
  const metadata=exactToolAvailability({verified:true,workspaceId:work.id,historyIndex:props.historyIndex,navigationPending:false,browsingReference:!!work.state.browsingReference,viewer:isViewer});current={range,selected,editText,mode,boundary,lens,focus,context,properties,note,notice,metadata,commands};
  return {state:work.state,range,strand:'+',mode,color:'#123456',noteText:'Retained note',selectionIntent:intent,selectionScope:scope,selectionToken:commands.exactSelectionToken,onSelectIntervals:commands.selectIntervals,onRange:commands.prepareExactRange,onPin:commands.placePin,onAnnotation:payload=>commands.annotateExact(payload,{scope,selectionToken:commands.exactSelectionToken,propagateError:true}),onReconcileSelection:commands.reconcileExactSelections,onClose:()=>commands.chooseTool('orbit'),onError:error=>errors.push(error.message),...metadata,...props.availabilityPatch};
 }});
}
const button=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)===label);

test('live viewer retains actual local contiguous inspection while durable disjoint control explains its restriction',()=>panel(async f=>{
 const last=f.env.nativeNodes().find(node=>node.props['aria-label']==='Selection last base');await act(async()=>last.props.onChange({target:{value:'3'}}));await act(async()=>button(f.env,'Select exact interval').props.onClick());assert.deepEqual(f.current.range,{start:0,end:3});assert.deepEqual(f.actions,[],'actual viewer range path must stay local');
 const intervals=f.env.nativeNodes().find(node=>node.props['aria-label']==='Disjoint selection intervals');await act(async()=>intervals.props.onChange({target:{value:'1-3, 6-8'}}));assert.equal(button(f.env,'Select disjoint intervals').props.disabled,true);assert.ok(f.env.nativeNodes().some(node=>chromeText(node).includes('This workspace is read-only. You can inspect a range, but cannot save annotations or selections.')));assert.deepEqual(f.actions,[]);
},{viewer:true,mode:'select'}));

test('retained highlight after role change is disabled with current reason and preserves its note',()=>panel(async f=>{
 const old=button(f.env,'Save highlight').props.onClick;f.workRef.current={...f.workRef.current,owner:'other',roles:{'SIMULATED-availability-A':'viewer'}};await act(async()=>old());assert.deepEqual(f.actions,[],'actual command denies the old permitted UI callback before React');await f.render({});
 const save=button(f.env,'Save highlight');assert.equal(save.props.disabled,true);assert.ok(save.props['aria-describedby']);assert.equal(f.env.nativeNodes().find(node=>node.props['aria-label']==='Genomic annotation text').props.value,'Retained note');await act(async()=>save.props.onClick());assert.deepEqual(f.actions,[]);
}));

test('partial wired availability fails closed without changing prepared data',()=>panel(async f=>{
 assert.equal(button(f.env,'Save highlight').props.disabled,true);assert.equal(button(f.env,'Select exact interval').props.disabled,true);assert.ok(f.env.nativeNodes().some(node=>chromeText(node).includes('Exact tool availability could not be verified.')));await act(async()=>button(f.env,'Save highlight').props.onClick());assert.deepEqual(f.actions,[]);
},{availabilityPatch:{rangeAvailability:undefined}}));
