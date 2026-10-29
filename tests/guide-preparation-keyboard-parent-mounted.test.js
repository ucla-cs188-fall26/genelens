import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedProviderUI} from './helpers/provider-ui-mounted.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {initialState} from '../shared/model.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
const raw='{ "maxGuides":96, "spacing":100, "gcMin":0.4, "gcMax":0.6, "targets":[{"id":"original-target","opaque":[3,2,1]}], "candidates":[{"id":"original-guide","targets":["original-target"],"unknown":{"bytes":"retain"}}], "unknown":{"large":9007199254740993}, "untouched":null }';
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
let serial=0;
// Actual OptimizationPanel updatePreparationInputs, actual private tool writer,
// actual binding+fragment ACK and actual child. Separate controlled host roots
// expose native handlers; this is no browser/IME-device/AT acceptance claim.
async function fixture(run,{kind='crispr',input=raw,onInputIntent}={}){
 const oldStorage=globalThis.localStorage,values=new Map(),actor='guide-keyboard-parent',workspaceId='guide-keyboard-parent-'+(++serial),requests=[],intents=[],errors=[];
 globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value))};activateWorkspaceFieldActor(actor);
 const entry=workspaceFieldStore.acquire(workspaceId,'optimization:tool:'+kind,'input',input);workspaceFieldStore.set(entry,input);workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization','ownership:'+kind,{}),{$dataset:'user-supplied'});
 const state={...initialState(),genome:'custom',chrom:'SIMULATED',source:'SIMULATED',sequence:'AACCGG',reference:'AACCGG'};
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state,onError:error=>errors.push(error),onInputIntent:()=>{intents.push(true);return onInputIntent?.();}},
 {initialFields:{kind},api:(path,body)=>{requests.push({path,body});return Promise.resolve([]);},download(){},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async parent=>{
  const childProps=()=>{const form=parent.find(node=>node.type?.name==='GuidePreparationFields');assert.ok(form);return form.props;};
  await mountedChrome('GuidePreparationFields',childProps(),async child=>{
   const field=key=>child.env.nativeNodes().find(node=>node.props['data-guide-field']===key),button=()=>child.env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)==='Update guide inputs');
   const sync=()=>child.render(childProps());
   const keyEvent=(node,key,extra={})=>({key,target:node,currentTarget:node,prevented:false,stopped:false,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},...extra});
   await run({parent,child,field,button,sync,entry,workspaceId,requests,intents,errors,get input(){return workspaceFieldStore.value(entry);},keyEvent,
    change:async(key,value)=>{await act(async()=>field(key).props.onChange({target:{value}}));await sync();},
    key:async(key,name,extra={})=>{const node=field(key),event=keyEvent(node,name,extra);assert.equal(typeof node.props.onKeyDown,'function');await act(async()=>node.props.onKeyDown(event));await sync();return event;},
    render:async patch=>{await parent.render(patch);await sync();},
    update:async()=>{await act(async()=>button().props.onClick());await sync();}
   });
  });
 });}finally{activateWorkspaceFieldActor(null);if(oldStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=oldStorage;}
}

test('actual parent focused Enter commits one guide scalar and carries unrelated raw siblings through original fragment ACK',()=>fixture(async f=>{
 await f.change('spacing','-');await f.change('maxOffTarget','0.2500');await f.change('maxGuides','3e0');const event=await f.key('maxGuides','Enter');assert.equal(event.prevented,true);assert.equal(event.stopped,true);assert.equal(JSON.parse(f.input).maxGuides,3);assert.equal(JSON.parse(f.input).spacing,100);assert.equal(Object.hasOwn(JSON.parse(f.input),'maxOffTarget'),false);assert.equal(f.field('spacing').props.value,'-');assert.equal(f.field('maxOffTarget').props.value,'0.2500');assert.equal(f.field('maxGuides').props.value,'3');assert.equal(f.input,raw.replace('"maxGuides":96','"maxGuides":3'));assert.equal(f.intents.length,1);assert.deepEqual(f.requests,[]);
 const restored=await f.key('spacing','Escape');assert.equal(restored.prevented,true);assert.equal(f.field('spacing').props.value,'100');assert.equal(f.field('maxOffTarget').props.value,'0.2500');assert.equal(f.intents.length,1);await f.key('maxOffTarget','Enter');assert.equal(JSON.parse(f.input).maxOffTarget,.25);assert.equal(f.field('maxOffTarget').props.value,'0.25');assert.deepEqual(JSON.parse(f.input).targets,JSON.parse(raw).targets);assert.deepEqual(JSON.parse(f.input).candidates,JSON.parse(raw).candidates);assert.ok(f.input.includes('9007199254740993'));assert.deepEqual(f.requests,[]);
}));

test('actual parent GC Enter validates and commits only the explicit staged GC pair; Escape remains focused-only',()=>fixture(async f=>{
 await f.change('maxGuides','-');await f.change('gcMin','0.8');await f.change('gcMax','0.3');await f.key('gcMin','Enter');assert.equal(f.input,raw);assert.equal(f.intents.length,0);assert.ok(f.child.env.nativeNodes().some(node=>node.props.role==='alert'&&chromeText(node).includes('Minimum GC')));assert.equal(f.field('gcMin').props.value,'0.8');assert.equal(f.field('gcMax').props.value,'0.3');await f.key('gcMin','Escape');assert.equal(f.field('gcMin').props.value,'0.4');assert.equal(f.field('gcMax').props.value,'0.3');await f.change('gcMin','0.2');await f.key('gcMax','Enter');assert.equal(JSON.parse(f.input).gcMin,.2);assert.equal(JSON.parse(f.input).gcMax,.3);assert.equal(f.field('maxGuides').props.value,'-');assert.equal(JSON.parse(f.input).maxGuides,96);assert.equal(f.intents.length,1);assert.deepEqual(f.requests,[]);
}));

test('actual parent original atomic Update guide inputs still validates and submits every staged field',()=>fixture(async f=>{
 await f.change('maxGuides','4');await f.change('spacing','-');await f.update();assert.equal(f.input,raw);assert.equal(f.intents.length,0);await f.change('spacing','250');await f.change('gcMin','0.2');await f.change('gcMax','0.7');await f.update();const data=JSON.parse(f.input);assert.equal(data.maxGuides,4);assert.equal(data.spacing,250);assert.equal(data.gcMin,.2);assert.equal(data.gcMax,.7);assert.ok(f.input.includes('9007199254740993'));assert.deepEqual(f.requests,[]);
}));

for(const outcome of ['accepted','rejected'])test('actual asynchronous parent '+outcome+' guide Enter retains siblings and consumes only confirmed original raw keys',async()=>{
 const gate=deferred();await fixture(async f=>{await f.change('spacing','-');await f.change('maxGuides','5e0');const node=f.field('maxGuides'),event=f.keyEvent(node,'Enter');assert.equal(typeof node.props.onKeyDown,'function');await act(async()=>node.props.onKeyDown(event));assert.equal(f.input,raw);assert.equal(f.field('spacing').props.value,'-');const retained=node.props.onKeyDown,duplicate=f.keyEvent(node,'Enter');await act(async()=>retained(duplicate));assert.equal(f.intents.length,1,'old pre-React event cannot duplicate an in-flight parent intent');await act(async()=>outcome==='accepted'?gate.resolve():gate.reject(Error('Original parent refused')));await f.sync();assert.equal(f.field('spacing').props.value,'-');assert.equal(f.input,outcome==='accepted'?raw.replace('"maxGuides":96','"maxGuides":5'):raw);assert.equal(f.field('maxGuides').props.value,outcome==='accepted'?'5':'5e0');assert.equal(f.errors.length,outcome==='accepted'?0:1);assert.deepEqual(f.requests,[]);},{onInputIntent:()=>gate.promise});
});

test('actual guide keys ignore composing,229,modifier and descendant events and never borrow stale input/readonly/source callbacks',()=>fixture(async f=>{
 await f.change('spacing','-');await f.change('maxGuides','7');const node=f.field('maxGuides');assert.equal(typeof node.props.onCompositionStart,'function');await act(async()=>node.props.onCompositionStart({}));const ime=await f.key('maxGuides','Enter');assert.equal(ime.prevented,false);await act(async()=>f.field('maxGuides').props.onCompositionEnd({}));for(const extra of [{isComposing:true},{nativeEvent:{isComposing:true}},{keyCode:229},{nativeEvent:{keyCode:229}},{ctrlKey:true},{altKey:true},{metaKey:true},{shiftKey:true},{target:{}}]){const ignored=await f.key('maxGuides','Enter',extra);assert.equal(ignored.prevented,false);}assert.equal(f.input,raw);const retained=f.field('maxGuides').props.onKeyDown,oldNode=f.field('maxGuides');await f.render({readOnly:true});await act(async()=>retained(f.keyEvent(oldNode,'Enter')));assert.equal(f.input,raw);await f.render({readOnly:false});await act(async()=>retained(f.keyEvent(oldNode,'Enter')));assert.equal(f.input,raw,'readonly ABA cannot renew a captured keyboard owner');assert.deepEqual(f.requests,[]);
}));

test('actual parent pre-React second Enter cannot overwrite committed field or consume a sibling draft',()=>fixture(async f=>{
 await f.change('spacing','-');await f.change('maxGuides','6');const node=f.field('maxGuides'),retained=node.props.onKeyDown;assert.equal(typeof retained,'function');await act(async()=>{retained(f.keyEvent(node,'Enter'));retained(f.keyEvent(node,'Enter'));});await f.sync();assert.equal(f.intents.length,1);assert.equal(JSON.parse(f.input).maxGuides,6);assert.equal(JSON.parse(f.input).spacing,100);assert.equal(f.field('spacing').props.value,'-');await act(async()=>retained(f.keyEvent(node,'Escape')));assert.equal(f.field('spacing').props.value,'-');assert.deepEqual(f.requests,[]);
}));

for(const outcome of ['false','throw'])test('guide synchronous parent '+outcome+' preserves every original raw draft and existing validation error',()=>fixture(async f=>{
 await f.change('maxGuides','8e0');await f.change('gcMin','0.8');await f.change('gcMax','0.3');await f.key('gcMin','Enter');const before=f.child.env.nativeNodes().filter(node=>node.props.role==='alert').map(chromeText);assert.ok(before.some(text=>text.includes('Minimum GC')));await f.child.render({onChange:()=>{if(outcome==='throw')throw Error('Synchronous original parent refused');return false;}});const node=f.field('maxGuides'),event=f.keyEvent(node,'Enter');await act(async()=>node.props.onKeyDown(event));await f.sync();assert.equal(f.input,raw);assert.equal(f.field('maxGuides').props.value,'8e0');assert.equal(f.field('gcMin').props.value,'0.8');assert.equal(f.field('gcMax').props.value,'0.3');assert.deepEqual(f.child.env.nativeNodes().filter(node=>node.props.role==='alert').map(chromeText),before);assert.equal(f.intents.length,0);assert.deepEqual(f.requests,[]);
}));

test('actual private input receipt rejects old guide Enter before React and after input ABA',()=>fixture(async f=>{
 await f.change('spacing','-');await f.change('maxGuides','9');const node=f.field('maxGuides'),retained=node.props.onKeyDown;assert.equal(typeof retained,'function');await act(async()=>{workspaceFieldStore.set(f.entry,raw+' ');retained(f.keyEvent(node,'Enter'));workspaceFieldStore.set(f.entry,raw);retained(f.keyEvent(node,'Enter'));});await f.sync();assert.equal(f.input,raw);assert.equal(f.intents.length,0);await act(async()=>retained(f.keyEvent(node,'Escape')));assert.equal(f.input,raw);assert.deepEqual(f.requests,[]);
}));

test('actual retained guide keys reject source ABA and actor retirement before React',()=>fixture(async f=>{
 await f.change('maxGuides','10');const node=f.field('maxGuides'),retained=node.props.onKeyDown;assert.equal(typeof retained,'function');const original=f.parent.props().state;await f.render({state:{...original,sequenceRevision:{id:'replacement-source'}}});await f.render({state:original});await act(async()=>retained(f.keyEvent(node,'Enter')));assert.equal(f.input,raw);await f.change('maxGuides','11');const actorNode=f.field('maxGuides'),actorKey=actorNode.props.onKeyDown;await act(async()=>{activateWorkspaceFieldActor(null);actorKey(f.keyEvent(actorNode,'Enter'));});assert.equal(f.intents.length,0);assert.deepEqual(f.requests,[]);
}));

test('actual own scalar ACK preserves a sibling ongoing composition and focused Escape waits for composition end',()=>fixture(async f=>{
 await f.change('gcMin','-');const composing=f.field('gcMin');assert.equal(typeof composing.props.onCompositionStart,'function');await act(async()=>composing.props.onCompositionStart({}));await f.change('maxGuides','12');await f.key('maxGuides','Enter');assert.equal(JSON.parse(f.input).maxGuides,12);assert.equal(f.field('gcMin').props.value,'-');const ignored=await f.key('gcMin','Escape');assert.equal(ignored.prevented,false);assert.equal(f.field('gcMin').props.value,'-');await act(async()=>f.field('gcMin').props.onCompositionEnd({}));await f.key('gcMin','Escape');assert.equal(f.field('gcMin').props.value,'0.4');assert.equal(f.intents.length,1);assert.deepEqual(f.requests,[]);
}));

for(const kind of ['minimal-guides','multiplex-crispr','population-crispr'])test('actual '+kind+' focused guide Enter retains mode filters and omitted scalar/default/unknown bytes',()=>fixture(async f=>{
 await f.change('spacing','-');await f.change('maxGuides','13');await f.key('maxGuides','Enter');assert.equal(f.input,raw.replace('"maxGuides":96','"maxGuides":13'));assert.equal(f.field('spacing').props.value,'-');assert.equal(!!f.field('lambda'),kind==='multiplex-crispr');assert.equal(!!f.field('populationCoverage'),kind==='population-crispr');assert.equal(!!f.field('minEfficiency'),kind==='population-crispr');assert.deepEqual(f.requests,[]);
},{kind}));
