import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import {createWorkspaceAnnotationCommands} from '../src/workspace-annotation-commands.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {motifAnnotationSourceKey} from '../shared/motif-annotation-preparation.js';
import {nativeSelectionSource} from '../src/workspace-selection-focus.js';

function fixture(){
 const calls=[],intent=createSelectionIntent(),values={range:{start:0,end:0},selected:null},state={genome:'custom',chrom:'x',start:100,end:104,sequence:'ACGT',sequenceRevision:{id:'r1'}},work={id:'A',state};
 const input={historyIndex:null,state,work,user:{id:'u'},activeStrand:'+',interactionMode:'highlight',preparedNote:'Prepared',color:'#abc',range:{start:1,end:3},annotation:'Note',shownView:{span:36},socket:{current:{readyState:1,send:value=>calls.push(['cursor',JSON.parse(value)])}},workRef:{current:work},statusIdentity:{current:{userId:'u'}},committedDraftAcceptance:{current:{historyIndex:null}},loadGeneration:{current:1},selectionIntent:intent,captureModalSession:()=>1,isCurrentModalSession:value=>value===1,action:(...args)=>{calls.push(['action',...args]);return Promise.resolve({id:'saved'});}};
 const modalSession={current:1};input.captureModalSession=()=>modalSession.current;input.isCurrentModalSession=token=>token===modalSession.current;
 input.annotationFormIntent={current:0};
 for(const name of ['setSelected','setPropertiesOpen','setRange','setEditSequence','setNoteEditor','setNotice','setNumericPinBoundary','setInteractionMode','setContextMenu','setLensOpen','setFocusToken','setAnnotation'])input[name]=value=>{calls.push([name,value]);const key=name==='setRange'?'range':name==='setSelected'?'selected':name;values[key]=typeof value==='function'?value(values[key]):value;};
 for(const name of ['setSelected','setRange','setEditSequence','setNumericPinBoundary','setInteractionMode'])input[name]=intent.wrap(input[name]);
 return {calls,values,input,intent,modalSession,create:()=>createWorkspaceAnnotationCommands(input)};
}

test('opt-in annotation forwards original ID and private ticket and returns actual event without clearing manual draft',async()=>{
 const f=fixture(),ticket={},event={id:'original',type:'annotation',userId:'u',payload:{kind:'highlight'}},payload={kind:'highlight',start:0,end:1,label:'Motif'},owner={workspaceId:'A',userId:'u',generation:1,historyIndex:null,session:1,sourceKey:motifAnnotationSourceKey(f.input.state)};f.input.action=async(...args)=>{f.calls.push(args);return event;};assert.equal(await f.create().annotate(payload,{expectedOwner:owner,propagateError:true,operationId:'original',issueTicket:ticket}),event);assert.deepEqual(f.calls,[['annotation',payload,false,null,'original',ticket]]);assert.equal(f.input.annotationFormIntent.current,0);
});
test('opt-in annotation failure propagates while legacy explicit caller still preserves its existing swallowed-error contract',async()=>{
 const f=fixture(),failure=Error('held response failed');f.input.action=async()=>{throw failure;};await assert.rejects(f.create().annotate({start:0,end:1},{propagateError:true}),error=>error===failure);assert.equal(await f.create().annotate({start:0,end:1}),undefined);assert.equal(f.calls.length,0);
});
test('opt-in motif command refuses a retired original owner before transport invocation',async()=>{
 for(const change of [f=>{f.input.workRef.current={...f.input.work,id:'B'};},f=>{f.input.statusIdentity.current.userId='other';},f=>{f.input.loadGeneration.current++;},f=>{f.input.committedDraftAcceptance.current.historyIndex=1;},f=>{f.modalSession.current=2;},f=>{f.input.workRef.current={...f.input.work,state:{...f.input.state,sequenceRevision:{id:'new'}}};}]){
  const f=fixture(),commands=f.create(),expectedOwner={workspaceId:'A',userId:'u',generation:1,historyIndex:null,session:1,sourceKey:motifAnnotationSourceKey(f.input.state)};change(f);await assert.rejects(commands.annotate({kind:'highlight',start:0,end:1},{propagateError:true,expectedOwner,operationId:'original'}),/context changed/);assert.equal(f.calls.length,0);
 }
});

test('actual feature commands preserve local-coordinate cursor, off-source inspection and replay guards',()=>{
 const f=fixture(),commands=f.create();assert.equal(f.calls.length,0);const feature={chrom:'x',start:101,end:103,name:'Gene'};commands.selectFeature(feature);assert.deepEqual(f.values.range,{start:1,end:3});assert.equal(f.values.setEditSequence,'CG');assert.deepEqual(f.calls.find(c=>c[0]==='cursor'),['cursor',{type:'cursor',position:1}]);assert.deepEqual(f.calls.at(-1),['action','selection',{start:101,end:103,name:'Gene'}]);f.calls.length=0;commands.sceneSelectFeature({...feature,chrom:'elsewhere'});assert.equal(f.calls.some(c=>c[0]==='setRange'),false);assert.deepEqual(f.calls.at(-1),['setPropertiesOpen',false]);f.input.historyIndex=1;f.calls.length=0;f.create().selectFeature(feature);assert.deepEqual(f.calls,[]);
});

test('actual transient range command uses canonical selection intent and exact-state updater without durable writes',()=>{
 const f=fixture(),commands=f.create();commands.selectRange({start:1,end:3},false);assert.deepEqual(f.values.range,{start:1,end:3});assert.equal(f.values.setEditSequence,'CG');assert.deepEqual(f.values.selected,{name:'Selected sequence',kind:'Selection',selectionSource:nativeSelectionSource(f.input.work,f.input.user.id),start:101,end:103});assert.equal(f.calls.some(c=>c[0]==='action'||c[0]==='cursor'),false);const count=f.calls.length;commands.selectRange({start:1,end:3},false);assert.equal(f.calls.length,count);f.input.setEditSequence('new draft');commands.selectRange({start:1,end:3},false);assert.ok(f.calls.length>count+1);
});

test('exact numeric preview returns a private current local selection receipt without saving or presence',()=>{
 for(const viewer of [false,true]){
  const f=fixture();if(viewer){const work={...f.input.work,owner:'other',roles:{u:'viewer'}};f.input.work=work;f.input.workRef.current=work;}
  const before=f.intent.capture(),receipt=f.create().previewExactRange({start:1,end:3});assert.equal(f.intent.isCurrent(before),false);assert.equal(f.intent.isCurrent(receipt),true);assert.deepEqual(f.values.range,{start:1,end:3});assert.equal(f.calls.some(call=>call[0]==='action'||call[0]==='cursor'||call[0]==='setLensOpen'),false);
  f.intent.invalidate();assert.equal(f.intent.isCurrent(receipt),false);
 }
});

test('exact preview refuses invalid coordinates and retired original selection modal actor or source',()=>{
 for(const range of [null,{start:-1,end:2},{start:2,end:1},{start:0,end:5},{start:1.5,end:2}]){const f=fixture();assert.equal(f.create().previewExactRange(range),null);assert.deepEqual(f.calls,[]);}
 for(const retire of [f=>f.intent.invalidate(),f=>{f.modalSession.current++;},f=>{f.input.statusIdentity.current.userId='other';},f=>{f.input.workRef.current={...f.input.work,id:'B'};},f=>{f.input.loadGeneration.current++;},f=>{f.input.committedDraftAcceptance.current.historyIndex=0;}]){const f=fixture(),commands=f.create();retire(f);assert.equal(commands.previewExactRange({start:1,end:3}),null);assert.deepEqual(f.calls,[]);}
});

test('actual final highlight command preserves annotation then cursor then selection ordering and strand',()=>{
 const f=fixture();f.create().selectRange({start:1,end:3});const durable=f.calls.filter(c=>c[0]==='action'||c[0]==='cursor');assert.deepEqual(durable,[['action','annotation',{kind:'highlight',start:1,end:3,label:'Highlight',strand:'+',color:'#abc'}],['cursor',{type:'cursor',position:1}],['action','selection',{kind:'interval',start:1,end:3,boundary:1,strand:'+',name:'Sequence range'}]]);assert.equal(f.calls.some(c=>c[0]==='setLensOpen'),false);f.input.historyIndex=0;f.calls.length=0;f.create().selectRange({start:0,end:1});assert.deepEqual(f.calls,[]);
});

test('actual pin command returns durable ACK but cannot replace newer tool/selection presentation',async()=>{
 const prior=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{configurable:true,value:{activeElement:{}}});try{const f=fixture();let release;f.input.action=(...args)=>{f.calls.push(['action',...args]);return new Promise(resolve=>release=resolve);};const commands=f.create(),pending=commands.placePin({offset:2});commands.chooseTool('orbit');assert.deepEqual(f.calls.slice(1).map(c=>c[0]),['setNumericPinBoundary','setInteractionMode','setContextMenu']);const before=f.calls.length;release({id:'durable'});assert.deepEqual(await pending,{id:'durable'});assert.equal(f.calls.length,before);assert.equal(f.calls[0][2].label,'Prepared');}finally{if(prior)Object.defineProperty(globalThis,'document',prior);else delete globalThis.document;}
});

test('actual annotation command preserves captured defaults and supplied payload while clearing original form after ACK',async()=>{
 const f=fixture(),commands=f.create();f.input.annotation='new render';await commands.annotate();assert.deepEqual(f.calls,[['action','annotation',{start:1,end:3,label:'Note',color:'#abc'}],['setAnnotation','']]);f.calls.length=0;const payload={label:'explicit',start:0,end:1};await commands.annotate(payload);assert.equal(f.calls[0][2],payload);assert.equal(f.calls.length,1,'Explicit workflow must not clear unrelated manual form');
});

test('mounted production range command uses the same wrapped React setters and canonical intent',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const f=fixture(),canvas={width:20,height:20},root=createRoot(canvas);let live;
 function Harness(){const [range,rawRange]=useState({start:0,end:0}),[selected,rawSelected]=useState(null),[text,rawText]=useState(''),[setters]=useState(()=>({setRange:f.intent.wrap(rawRange),setSelected:f.intent.wrap(rawSelected),setEditSequence:f.intent.wrap(rawText)}));const commands=createWorkspaceAnnotationCommands({...f.input,...setters});live={commands,range,selected,text};return null;}
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));const token=f.intent.capture();await act(async()=>live.commands.selectRange({start:1,end:3},false));assert.equal(f.intent.isCurrent(token),false);assert.deepEqual(live.range,{start:1,end:3});assert.equal(live.text,'CG');const selected=live.selected;await act(async()=>live.commands.selectRange({start:1,end:3},false));assert.equal(live.selected,selected);}finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});

test('App retains selection wrappers and initializes one domain factory after committed draft acceptance without hooks in factory',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),source=await readFile(new URL('../src/workspace-annotation-commands.js',import.meta.url),'utf8');assert.ok(app.indexOf('=useEditorDraftAcceptance(')<app.indexOf('=createWorkspaceAnnotationCommands('));assert.match(app,/setInteractionMode:intent.wrap\(rawSetInteractionMode\)/);assert.match(app,/setNumericPinBoundary:intent.wrap\(rawSetNumericPinBoundary\)/);assert.doesNotMatch(source,/useRef|useState|useEffect|useMemo|createSelectionIntent/);assert.doesNotMatch(app,/function (selectFeature|sceneSelectFeature|placePin|chooseTool|selectRange|annotate)\(/);
});

test('actual manual annotation and shared color inputs synchronously consume form intent including ABA',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),annotationFormIntent={current:0},values=[],load=name=>{const marker=`const ${name}=`,start=app.indexOf(marker),end=app.indexOf('\n',start);assert.ok(start>=0&&end>start);const expression=app.slice(start+marker.length,end).trim().replace(/;$/,'');return Function('annotationFormIntent','setAnnotation','rawSetColor',`return (${expression});`)(annotationFormIntent,value=>values.push(['text',value]),value=>values.push(['color',value]));},change=load('changeAnnotation'),color=load('setColor');change({target:{value:'Original'}});change({target:{value:'Away'}});change({target:{value:'Original'}});color('#000000');color('#66dfb1');assert.equal(annotationFormIntent.current,5);assert.deepEqual(values.map(value=>value[0]),['text','text','text','color','color']);assert.match(app,/onAnnotationChange=\{changeAnnotation\}/);assert.match(app,/onColorChange=\{\(e\) => setColor\(e.target.value\)\}/);
});

test('held manual annotation save cannot clear changed or same-value ABA draft',async()=>{
 for(const label of ['New label','Note']){const f=fixture();let release;f.input.action=(...args)=>{f.calls.push(['action',...args]);return new Promise(resolve=>release=resolve);};const pending=f.create().annotate();f.input.annotationFormIntent.current+=2;f.input.annotation=label;release({id:'durable'});await pending;assert.deepEqual(f.calls,[['action','annotation',{start:1,end:3,label:'Note',color:'#abc'}]]);assert.equal(f.input.annotation,label);}
});

test('annotation ACK cannot clear changed selection tool modal actor workspace navigation or replay context',async()=>{
 for(const context of ['selection','tool','modal','actor','workspace','navigation','replay']){const f=fixture();let release;f.input.action=()=>new Promise(resolve=>release=resolve);const pending=f.create().annotate();if(context==='selection')f.input.setRange({start:0,end:1});if(context==='tool')f.input.setInteractionMode('draw');if(context==='modal')f.modalSession.current++;if(context==='actor')f.input.statusIdentity.current={userId:'other'};if(context==='workspace')f.input.workRef.current={id:'B'};if(context==='navigation')f.input.loadGeneration.current++;if(context==='replay')f.input.committedDraftAcceptance.current.historyIndex=2;const before=f.calls.length;release();await pending;assert.equal(f.calls.length,before,context);}
});

test('explicit annotation payload never consumes or clears manual draft even with same owner',async()=>{
 const f=fixture(),payload={start:0,end:2,label:'Motif result',provenance:{source:'SIMULATED scientific result'}};await f.create().annotate(payload);assert.equal(f.calls.length,1);assert.equal(f.calls[0][2],payload);assert.equal(f.input.annotationFormIntent.current,0);assert.equal(f.input.annotation,'Note');
});

test('owned manual annotation clear consumes intent once across parallel durable completions',async()=>{
 const f=fixture(),releases=[];f.input.action=()=>new Promise(resolve=>releases.push(resolve));const commands=f.create(),first=commands.annotate(),second=commands.annotate();releases[1]();await second;releases[0]();await first;assert.deepEqual(f.calls,[['setAnnotation','']]);assert.equal(f.input.annotationFormIntent.current,1);
});

test('failed manual annotation preserves draft and intent without clearing',async()=>{
 const f=fixture();f.input.action=async()=>{throw Error('Rejected durable save');};await f.create().annotate();assert.deepEqual(f.calls,[]);assert.equal(f.input.annotationFormIntent.current,0);
});

test('retained annotation callback cannot adopt new same-turn field or selection ownership',async()=>{
 for(const context of ['field','selection','modal']){const f=fixture();let session=1;f.input.captureModalSession=()=>session;f.input.isCurrentModalSession=value=>value===session;const old=f.create();if(context==='field')f.input.annotationFormIntent.current++;if(context==='selection')f.input.setRange({start:0,end:1});if(context==='modal')session++;const before=f.calls.length;await old.annotate();assert.deepEqual(f.calls.slice(before).filter(call=>call[0]==='action'),[],'retained manual target cannot be dispatched after preparation intent changed');if(context!=='modal')assert.match(f.calls.at(-1)[1],/changed.*current target/);f.calls.length=0;await f.create().annotate();assert.deepEqual(f.calls.filter(call=>call[0]==='action'),[['action','annotation',{start:1,end:3,label:'Note',color:'#abc'}]],'fresh current manual preparation remains usable');}
});
