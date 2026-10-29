import test from 'node:test';
import assert from 'node:assert/strict';
import {act,useMemo,useRef,useState} from 'react';
import {initialState,applyAction} from '../shared/model.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createModalSession} from '../shared/modal-session.js';
import {createWorkspaceAnnotationCommands} from '../src/workspace-annotation-commands.js';
import {mountedChrome,chromeText,openExactPrecision} from './helpers/mounted-workspace-chrome.js';
const field=(env,name)=>env.nativeNodes().find(node=>node.props['aria-label']===name);
const button=(env,text)=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)===text);
async function panel(run,{viewer=false,selection=null,receipt='actual',hold=false}={}){
 const actor='SIMULATED-preview-owner',state={...applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-preview',start:0,sequence:'ACGTACGTACGT'}}),selection},workRef={current:{id:'SIMULATED-preview-work',owner:viewer?'other':actor,roles:viewer?{[actor]:'viewer'}:{},state,initial:state,revision:0,events:[]}},intent=createSelectionIntent(),scope={},modal=createModalSession('preview'),actions=[],socketMessages=[];let current,updateWork,echo,held;
 const accept=(type,payload,id)=>{const work=workRef.current,event={id:id||'SIMULATED-'+(work.revision+1),type,payload,userId:actor,revision:work.revision+1};workRef.current={...work,state:applyAction(work.state,event),revision:event.revision,events:[...work.events,event]};updateWork(workRef.current);return event;};
 const action=(type,payload,history,navigation,id)=>{actions.push({type,payload});if(hold&&type==='selection')return new Promise(resolve=>{held=()=>resolve(accept(type,payload,id));});return Promise.resolve(accept(type,payload,id));};
 await mountedChrome('ExactTools',{},async value=>{
  await openExactPrecision(value.env);
  try{await run({...value,workRef,intent,actions,socketMessages,get current(){return current;},echo:async range=>act(async()=>echo(range)),neutralAck:async()=>act(async()=>accept('view',{center:4,span:8})),ack:async()=>act(async()=>held?.())});}
  finally{if(held)await act(async()=>held());}
 },{componentExport:'ExactTools',useProps:()=>{
  const [work,setWork]=useState(workRef.current),[range,rawRange]=useState({start:0,end:2}),[selected,rawSelected]=useState(null),[text,rawText]=useState(''),[mode,rawMode]=useState('highlight'),[boundary,rawBoundary]=useState(null),[lens,setLensOpen]=useState(false),[properties,setPropertiesOpen]=useState(false),[note,setNoteEditor]=useState(null),[notice,setNotice]=useState(''),[context,setContextMenu]=useState(null),[focus,setFocusToken]=useState(0),[annotation,setAnnotation]=useState('');updateWork=setWork;echo=rawRange;
  const setters=useMemo(()=>({setRange:intent.wrap(rawRange),setSelected:intent.wrap(rawSelected),setEditSequence:intent.wrap(rawText),setInteractionMode:intent.wrap(rawMode),setNumericPinBoundary:intent.wrap(rawBoundary)}),[]),form=useRef(0);
  const commands=createWorkspaceAnnotationCommands({historyIndex:null,state:work.state,work,user:{id:actor},activeStrand:'+',interactionMode:mode,preparedNote:'',color:'#123456',range,annotation,annotationFormIntent:form,shownView:{span:36},socket:{current:{readyState:1,send:value=>socketMessages.push(value)}},workRef,statusIdentity:{current:{userId:actor}},committedDraftAcceptance:{current:{historyIndex:null}},loadGeneration:{current:1},selectionIntent:intent,exactSelectionScope:scope,captureModalSession:()=>modal.capture(),isCurrentModalSession:token=>modal.isCurrent(token),action,...setters,setPropertiesOpen,setNoteEditor,setNotice,setContextMenu,setLensOpen,setFocusToken,setAnnotation});
  current={range,commands,lens,properties,note,notice,context,focus,selected,text,boundary};
  return {state:work.state,range,strand:'+',mode,selectionIntent:intent,selectionScope:scope,selectionToken:commands.exactSelectionToken,onPreviewRange:receipt==='actual'?commands.previewExactRange:()=>receipt==='clone'?{...intent.capture()}:null,onRange:commands.prepareExactRange,onSelectIntervals:commands.selectIntervals,onAnnotation:payload=>commands.annotateExact(payload,{scope,selectionToken:commands.exactSelectionToken,propagateError:true}),onPin:commands.placePin,onClose(){},onError:error=>{throw error;}};
 }});
}
for(const viewer of [false,true])test('actual '+(viewer?'viewer':'editor')+' coordinate composition owns provisional text without changing the preview or issuing actions',()=>panel(async f=>{
 const first=()=>field(f.env,'Selection first base'),last=()=>field(f.env,'Selection last base');
 await act(async()=>last().props.onChange({target:{value:'6'}}));await act(async()=>first().props.onChange({target:{value:'2'}}));assert.deepEqual(f.current.range,{start:1,end:6});
 const before=first(),oldSelect=button(f.env,'Select exact interval').props.onClick,oldSave=button(f.env,'Save highlight').props.onClick;const target={value:'3'};
 await act(async()=>{before.props.onCompositionStart?.({target,currentTarget:target});before.props.onChange({target,currentTarget:target,isComposing:true,nativeEvent:{isComposing:true}});oldSelect();oldSave();});
 assert.deepEqual(f.current.range,{start:1,end:6},'provisional composition must not publish a new numeric range');assert.deepEqual(f.actions,[]);assert.equal(String(first().props.value),'3');
 for(const key of ['Enter','Escape']){const node=first();await act(async()=>node.props.onKeyDown({target:node,currentTarget:node,key,preventDefault(){}}));assert.equal(String(first().props.value),'3','the field composition marker must exclude even an unmarked terminal key');assert.deepEqual(f.current.range,{start:1,end:6});}
 assert.equal(typeof first().props.onCompositionEnd,'function');await act(async()=>first().props.onCompositionEnd({target,currentTarget:target}));assert.deepEqual(f.current.range,{start:2,end:6},'settled valid whole pair enters the original preview receipt');assert.deepEqual(f.actions,[]);
 const stale=first().props.onCompositionEnd;await act(async()=>f.current.commands.selectRange({start:0,end:4},false));const retiredValue={value:'5'};await act(async()=>stale({target:retiredValue,currentTarget:retiredValue}));assert.equal(first().props.value,1);assert.equal(last().props.value,4);assert.deepEqual(f.actions,[],'retired composition callback cannot adopt a new selected target');
},{viewer}));
test('actual composition start retires retained explicit Select and Save before the first input event',()=>panel(async f=>{
 const first=field(f.env,'Selection first base'),select=button(f.env,'Select exact interval').props.onClick,save=button(f.env,'Save highlight').props.onClick;
 await act(async()=>{first.props.onCompositionStart?.({target:first,currentTarget:first});select();save();});assert.deepEqual(f.actions,[],'IME owns pending text before React commits or an input event supplies a character');
}));
for(const viewer of [false,true])test('actual '+(viewer?'viewer':'editor')+' exact coordinate pair keeps raw blanks and Escape without Select or Save',()=>panel(async f=>{
 const first=()=>field(f.env,'Selection first base'),last=()=>field(f.env,'Selection last base'),type=async(input,value)=>act(async()=>input().props.onChange({target:{value}})),key=async(input,key,extra={})=>{const node=input();await act(async()=>node.props.onKeyDown({target:node,currentTarget:node,key,preventDefault(){},...extra}));};
 await type(last,'6');await type(first,'2');assert.deepEqual(f.current.range,{start:1,end:6});assert.deepEqual(f.actions,[]);
 const oldSelect=button(f.env,'Select exact interval').props.onClick,oldSave=button(f.env,'Save highlight').props.onClick;
 await act(async()=>{first().props.onChange({target:{value:''}});oldSelect();oldSave();});assert.equal(first().props.value,'','clearing first base is a raw blank, never zero');assert.deepEqual(f.actions,[]);assert.deepEqual(f.current.range,{start:1,end:6});
 await key(first,'Enter');assert.deepEqual(f.actions,[]);assert.equal(first().props.value,'');
 for(const extra of [{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{isComposing:true},{nativeEvent:{keyCode:229}}])await key(first,'Escape',extra);assert.equal(first().props.value,'');await key(first,'Escape');assert.equal(first().props.value,2);assert.equal(last().props.value,6);
 await type(last,'-');assert.equal(last().props.value,'-');await key(last,'Enter');assert.deepEqual(f.actions,[]);await key(last,'Escape');assert.equal(last().props.value,6);
 await type(first,'');await type(last,'');await key(first,'Escape');assert.equal(first().props.value,2);assert.equal(last().props.value,'','restoring one endpoint retains the other raw draft');await key(last,'Escape');assert.equal(last().props.value,6);assert.deepEqual(f.current.range,{start:1,end:6});assert.deepEqual(f.actions,[]);
 await type(first,'3');assert.deepEqual(f.current.range,{start:2,end:6},'original valid pair still previews immediately');await key(first,'Enter');assert.deepEqual(f.actions,[],'field Enter never selects or annotates');
 const stale=first().props.onKeyDown;await f.echo({start:0,end:4});await act(async()=>f.current.commands.prepareExactRange({start:0,end:3}));const node=first();await act(async()=>stale({target:node,currentTarget:node,key:'Escape',preventDefault(){}}));assert.equal(first().props.value,1,'retired pair keys cannot restore old coordinates');
},{viewer}));
for(const viewer of [false,true])test('actual '+(viewer?'viewer':'editor')+' preview receipt updates only local inspection',()=>panel(async f=>{
 await act(async()=>field(f.env,'Selection first base').props.onChange({target:{value:'2'}}));
 assert.deepEqual(f.current.range,{start:1,end:2});assert.deepEqual(f.actions,[]);assert.deepEqual(f.socketMessages,[]);assert.equal(f.current.lens,false);assert.equal(f.current.properties,false);
},{viewer}));
test('owned parent preview echoes keep typed invalid coordinates; a new external intent takes ownership',()=>panel(async f=>{
 await act(async()=>field(f.env,'Selection last base').props.onChange({target:{value:'6'}}));
 await act(async()=>field(f.env,'Selection first base').props.onChange({target:{value:'8'}}));
 await f.echo({start:0,end:4});
 assert.equal(field(f.env,'Selection first base').props.value,8);assert.equal(field(f.env,'Selection last base').props.value,6);assert.equal(button(f.env,'Save highlight').props.disabled,true);
 await act(async()=>f.current.commands.selectRange({start:2,end:5},false));
 assert.equal(field(f.env,'Selection first base').props.value,3);assert.equal(field(f.env,'Selection last base').props.value,5);assert.deepEqual(f.actions,[]);
}));
for(const receipt of ['declined','clone'])test(receipt+' receipt cannot claim ownership of external range changes',()=>panel(async f=>{
 await act(async()=>field(f.env,'Selection first base').props.onChange({target:{value:'2'}}));
 await f.echo({start:3,end:6});
 assert.equal(field(f.env,'Selection first base').props.value,4);assert.equal(field(f.env,'Selection last base').props.value,6);assert.deepEqual(f.actions,[]);
},{receipt}));
test('actual neutral view ACK recaptures factory token without replacing an owned invalid numeric draft',()=>panel(async f=>{
 await act(async()=>field(f.env,'Selection last base').props.onChange({target:{value:'6'}}));
 await act(async()=>field(f.env,'Selection first base').props.onChange({target:{value:'8'}}));
 const before=f.current.commands.exactSelectionToken;
 await f.neutralAck();
 assert.notEqual(f.current.commands.exactSelectionToken,before);assert.equal(f.intent.isCurrent(before),true);
 assert.equal(field(f.env,'Selection first base').props.value,8);assert.equal(field(f.env,'Selection last base').props.value,6);
 assert.equal(button(f.env,'Save highlight').props.disabled,true);assert.deepEqual(f.actions,[]);
}));
test('actual neutral view ACK preserves an initially invalid numeric draft without preview authority',()=>panel(async f=>{
 await act(async()=>field(f.env,'Selection first base').props.onChange({target:{value:'8'}}));
 const before=f.current.commands.exactSelectionToken;
 await f.neutralAck();
 assert.notEqual(f.current.commands.exactSelectionToken,before);assert.equal(f.intent.isCurrent(before),true);
 assert.equal(field(f.env,'Selection first base').props.value,8);assert.equal(field(f.env,'Selection last base').props.value,2);
 assert.equal(button(f.env,'Save highlight').props.disabled,true);assert.deepEqual(f.actions,[]);
}));
test('initial invalid draft cannot borrow old form authority for changed or retired parent ranges',()=>panel(async f=>{
 await act(async()=>field(f.env,'Selection first base').props.onChange({target:{value:'8'}}));
 await f.echo({start:2,end:5});
 assert.equal(field(f.env,'Selection first base').props.value,3);assert.equal(field(f.env,'Selection last base').props.value,5);
 await act(async()=>field(f.env,'Selection first base').props.onChange({target:{value:'8'}}));
 f.intent.invalidate();await f.neutralAck();
 assert.equal(field(f.env,'Selection first base').props.value,3);assert.equal(field(f.env,'Selection last base').props.value,5);assert.deepEqual(f.actions,[]);
}));
test('a fresh external intent for identical coordinates retires the owned invalid draft',()=>panel(async f=>{
 await act(async()=>field(f.env,'Selection last base').props.onChange({target:{value:'6'}}));
 await act(async()=>field(f.env,'Selection first base').props.onChange({target:{value:'8'}}));
 // A separate selection owner can retire intent even when its coordinates
 // equal the existing range. Publish those same coordinates on the parent.
 f.intent.invalidate();
 await f.echo({start:0,end:6});
 assert.equal(field(f.env,'Selection first base').props.value,1);assert.equal(field(f.env,'Selection last base').props.value,6);assert.deepEqual(f.actions,[]);
}));
test('actual disjoint selection remains separate while a contiguous draft previews locally',()=>panel(async f=>{
 await act(async()=>field(f.env,'Selection last base').props.onChange({target:{value:'4'}}));
 assert.deepEqual(f.workRef.current.state.selection.intervals,[{start:0,end:3},{start:5,end:8}]);assert.equal(button(f.env,'Save highlight').props.disabled,true);assert.deepEqual(f.actions,[]);
 assert.match(chromeText(f.env.output),/Current selection: 1-3, 6-8; 6 bases/);assert.match(chromeText(f.env.output),/Prepared range/);
},{selection:{kind:'interval-set',intervals:[{start:0,end:3},{start:5,end:8}]}}));
test('actual older selection ACK cannot restore coordinates over a newer typed draft',()=>panel(async f=>{
 await act(async()=>field(f.env,'Selection last base').props.onChange({target:{value:'4'}}));
 await act(async()=>{button(f.env,'Select exact interval').props.onClick();});
 await act(async()=>field(f.env,'Selection first base').props.onChange({target:{value:'2'}}));
 await act(async()=>field(f.env,'Selection last base').props.onChange({target:{value:'1'}}));
 await f.ack();
 assert.equal(field(f.env,'Selection first base').props.value,2);assert.equal(field(f.env,'Selection last base').props.value,1);assert.equal(button(f.env,'Save highlight').props.disabled,true);
 await act(async()=>button(f.env,'Save highlight').props.onClick());
 assert.equal(f.actions.length,1);assert.equal(f.actions[0].type,'selection');
},{hold:true}));
for(const viewer of [false,true])test('actual '+(viewer?'viewer':'editor')+' retained composition end cannot overwrite a newer sibling coordinate',()=>panel(async f=>{
 const first=()=>field(f.env,'Selection first base'),last=()=>field(f.env,'Selection last base');
 await act(async()=>last().props.onChange({target:{value:'6'}}));await act(async()=>first().props.onChange({target:{value:'2'}}));
 const original=first(),target={value:'3'},heldEnd=original.props.onCompositionEnd;
 await act(async()=>{original.props.onCompositionStart({target,currentTarget:target});original.props.onChange({target,currentTarget:target,isComposing:true});});
 await act(async()=>last().props.onChange({target:{value:'8'}}));
 await act(async()=>heldEnd({target,currentTarget:target}));
 assert.deepEqual(f.current.range,{start:1,end:6},'retained composition end must not publish its old sibling value');assert.equal(last().props.value,8);assert.deepEqual(f.actions,[]);
 await act(async()=>first().props.onCompositionEnd({target,currentTarget:target}));
 assert.deepEqual(f.current.range,{start:2,end:8},'current DOM completion previews the latest whole pair');assert.equal(last().props.value,8);assert.deepEqual(f.actions,[]);
},{viewer}));