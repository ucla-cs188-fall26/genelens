import test from 'node:test';
import assert from 'node:assert/strict';
import {act,useMemo,useState,useRef} from 'react';
import {initialState,applyAction} from '../shared/model.js';
import {exactToolAvailability} from '../shared/exact-tool-availability.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createWorkspaceAnnotationCommands} from '../src/workspace-annotation-commands.js';
import {mountedChrome,chromeText,openExactPrecision} from './helpers/mounted-workspace-chrome.js';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createWorkspaceMenuCommandHandlers} from '../shared/workspace-menu-commands.js';
import {dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';

test('actual App Base-snapped range route admits a verified viewer mode used by the actual ExactTools gate',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),nodes=[];
 const visit=node=>{if(!node||typeof node!=='object')return;if(node.type)nodes.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);};visit(ast);
 const callbacks=nodes.find(node=>node.type==='VariableDeclarator'&&node.id.name==='menuCallbacks').init,property=callbacks.properties.find(node=>node.key?.name==='onSelect'),gate=nodes.find(node=>node.type==='LogicalExpression'&&node.operator==='&&'&&node.right?.type==='JSXElement'&&node.right.openingElement.name.name==='ExactTools');assert.ok(property);assert.ok(gate);
 let mode='orbit';const callback=Function('setInteractionMode','return ('+source.slice(property.value.start,property.value.end)+');')(value=>{mode=value;}),handlers=createWorkspaceMenuCommandHandlers({onSelect:callback});
 assert.equal(dispatchWorkspaceCommand('annotate.select',{readContext:()=>({canEdit:false,readOnly:true,replaying:false,commandState:{'annotate.select':{enabled:true}}}),readHandlers:()=>handlers}).executed,true);assert.equal(mode,'select');assert.equal(Function('interactionMode','return ('+source.slice(gate.left.start,gate.left.end)+');')(mode),true);
});

async function panel(run,{viewer=false,mode='highlight',historyIndex=null,availabilityPatch,contextPatch={}}={}){
 const actor='SIMULATED-availability-A',state=applyAction(initialState(),{id:'SIMULATED-seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-exact-permissions',start:0,sequence:'ACGTACGTACGT'}}),workRef={current:{id:'SIMULATED-permission-work',owner:viewer?'other':actor,roles:viewer?{[actor]:'viewer'}:{},state}},intent=createSelectionIntent(),scope={},actions=[],errors=[];let current;
 await mountedChrome('ExactTools',{mode,historyIndex,availabilityPatch,contextPatch},async harness=>{await openExactPrecision(harness.env);return run({...harness,workRef,intent,scope,actor,actions,errors,get current(){return current;}});},{componentExport:'ExactTools',useProps:props=>{
  const [range,rawRange]=useState({start:0,end:1}),[selected,rawSelected]=useState(null),[editText,rawText]=useState(''),[mode,rawMode]=useState(props.mode),[boundary,rawBoundary]=useState(null),[lens,setLensOpen]=useState(false),[focus,setFocusToken]=useState(0),[context,setContextMenu]=useState(null),[properties,setPropertiesOpen]=useState(false),[note,setNoteEditor]=useState(null),[notice,setNotice]=useState(''),[annotation,setAnnotation]=useState('');
  const setters=useMemo(()=>({setRange:intent.wrap(rawRange),setSelected:intent.wrap(rawSelected),setEditSequence:intent.wrap(rawText),setInteractionMode:intent.wrap(rawMode),setNumericPinBoundary:intent.wrap(rawBoundary)}),[]),formIntent=useRef(0),work=workRef.current,isViewer=work.owner!==actor&&work.roles?.[actor]==='viewer';
  const commands=createWorkspaceAnnotationCommands({historyIndex:props.historyIndex,state:work.state,work,user:{id:actor},activeStrand:'+',interactionMode:mode,preparedNote:'',color:'#123456',range,annotation,annotationFormIntent:formIntent,shownView:{span:36},socket:{current:null},workRef,statusIdentity:{current:{userId:actor}},committedDraftAcceptance:{current:{historyIndex:props.historyIndex}},loadGeneration:{current:1},selectionIntent:intent,exactSelectionScope:scope,captureModalSession:()=>scope,isCurrentModalSession:ticket=>ticket===scope,action:async(type,payload)=>{actions.push({type,payload});return {id:'SIMULATED-action',type,payload};},...setters,setPropertiesOpen,setNoteEditor,setNotice,setContextMenu,setLensOpen,setFocusToken,setAnnotation});
  const metadata=exactToolAvailability({verified:true,workspaceId:work.id,historyIndex:props.historyIndex,navigationPending:false,browsingReference:!!work.state.browsingReference,viewer:isViewer,...props.contextPatch});current={range,selected,editText,mode,boundary,lens,focus,context,properties,note,notice,metadata,commands};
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

for(const [label,contextPatch,historyIndex,reason]of [
 ['session',{verified:false},null,'Wait for your session to be verified before using exact tools.'],
 ['workspace',{workspaceId:null},null,'Open a workspace before using exact tools.'],
 ['history',{},2,'Return to the current revision before using exact tools.'],
 ['navigation',{navigationPending:true},null,'Wait for navigation to finish before using exact tools.'],
 ['reference',{browsingReference:true},null,'Return to the working DNA before using these project-coordinate tools.'],
])test(label+' restriction has one visible keyboard-reachable reason and guards direct handlers',()=>panel(async f=>{
 const save=button(f.env,'Save highlight'),range=button(f.env,'Select exact interval');assert.equal(save.props.disabled,true);assert.equal(range.props.disabled,true);assert.equal(save.props['aria-describedby'],range.props['aria-describedby']);const explanation=f.env.nativeNodes().filter(node=>node.tag==='p'&&node.props.id===save.props['aria-describedby']);assert.equal(explanation.length,1);assert.equal(chromeText(explanation[0]),reason);assert.equal(explanation[0].props.tabIndex,0);
 await act(async()=>save.props.onClick());await act(async()=>range.props.onClick());assert.deepEqual(f.actions,[]);assert.deepEqual(f.current.range,{start:0,end:1});
},{contextPatch,historyIndex}));

test('fresh neutral metadata objects preserve a retained current Save callback',()=>panel(async f=>{
 const old=button(f.env,'Save highlight').props.onClick;await f.render({});await act(async()=>old());assert.equal(f.actions.length,1);assert.deepEqual(f.actions[0],{type:'annotation',payload:{start:0,end:1,label:'Retained note',kind:'highlight',color:'#123456',strand:'+'}});
}));

test('all omitted metadata remains compatible, while accessor metadata never runs a reader during render',()=>panel(async f=>{
 assert.equal(button(f.env,'Save highlight').props.disabled,false);let reads=0;const mutation=Object.defineProperty({},'enabled',{get(){reads++;return true;}});await f.render({availabilityPatch:{mutationAvailability:mutation,rangeAvailability:{enabled:true}}});assert.equal(reads,0);assert.equal(button(f.env,'Save highlight').props.disabled,true);await act(async()=>button(f.env,'Save highlight').props.onClick());assert.deepEqual(f.actions,[]);assert.equal(reads,0);
},{availabilityPatch:{mutationAvailability:undefined,rangeAvailability:undefined}}));

test('live viewer can check an actual recorded selection receipt without issuing a mutation',()=>panel(async f=>{
 await act(async()=>f.current.commands.selectIntervals([{start:0,end:3},{start:5,end:8}]));const record=f.intent.getSelectionSnapshot(f.scope)[0];assert.equal(record.phase,'unconfirmed');const event={id:record.operationId,type:'selection',payload:f.actions[0].payload,userId:f.actor,revision:1},work=f.workRef.current;f.workRef.current={...work,owner:'other',roles:{[f.actor]:'viewer'},revision:1,events:[event],state:applyAction(work.state,event)};await f.render({});
 const check=button(f.env,'Check recorded selection');assert.ok(check);assert.equal(check.props.disabled,false);const before=f.actions.length;await act(async()=>check.props.onClick());assert.equal(f.actions.length,before,'the real factory reads the canonical prefix and does not call action');assert.deepEqual(f.intent.getSelectionSnapshot(f.scope),[]);assert.equal(button(f.env,'Save highlight').props.disabled,true,'read-only receipt inspection never grants annotation permission');assert.match(f.current.notice,/recorded selection receipt/);
}));
