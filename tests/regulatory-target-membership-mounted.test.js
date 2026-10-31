import {OptimizerPendingEditsContext,useOptimizerPendingEdits} from '../src/optimizer-pending-edits.js';
import test from 'node:test';import assert from 'node:assert/strict';import {act,createElement,useMemo,useSyncExternalStore} from 'react';import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';import {useWorkspaceToolField} from '../src/use-workspace-field.js';import {useOptimizerInputScope} from '../src/use-optimizer-input-scope.js';import {useOptimizerFragmentBuffer} from '../src/use-optimizer-fragment-buffer.js';import {useAnalysisBinding} from '../src/use-analysis-binding.js';import {workspaceFieldStore} from '../src/workspace-field-owner.js';
let serial=0;
async function fixture(raw,run,{deferWrite,standalone=false,retainActor=false}={}){const actor=createVerifiedToolActor('regulatory-target'),workspaceId='regulatory-target-'+(++serial);let current,writes=0,pendingCount=0;function PendingParent({Component,value}){const pending=useOptimizerPendingEdits(value.inputScope.owner,value.inputScope.isCurrent);pendingCount=pending.count;return createElement(OptimizerPendingEditsContext.Provider,{value:pending.registry},createElement(Component,value));}try{await mountedChrome('OptimizerPreparationFields',{kind:'regulatory',userId:'regulatory-target',sourceContext:{genome:'custom',chrom:'SIMULATED',sequenceRevision:'r1',workingSequence:'AACCGG'}},async f=>run({...f,actor,get input(){return current;},get writes(){return writes;},get pendingCount(){return pendingCount;},external:text=>act(async()=>workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization:tool:regulatory','input',raw),text)),field:key=>f.env.nativeNodes().find(node=>node.props['data-optimizer-field']===key),button:label=>f.env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)===label)}),{wrap:(Component,value)=>createElement(PendingParent,{Component,value}),useProps:props=>{const [input,setInput]=useWorkspaceToolField(workspaceId,'optimization','regulatory','input',raw),epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion),owner=useMemo(()=>({}),[]),inputScope=useOptimizerInputScope({workspaceId,panelScope:'optimization',kind:'regulatory',input,userId:'regulatory-target',enabled:true,owner,epoch}),fragmentBuffer=useOptimizerFragmentBuffer({workspaceId,panelScope:'optimization',kind:'regulatory',input,userId:'regulatory-target',epoch,sourceContext:props.sourceContext,enabled:true}),binding=useAnalysisBinding({workspaceId,kind:'regulatory',input,setInput,state:{sequence:'AACCGG',start:0,genome:'custom',chrom:'SIMULATED'},primerPresentation:{writer:setInput,owner,sourceContext:props.sourceContext,fragments:fragmentBuffer}});current=input;return {...props,input,owner,inputScope,fragmentBuffer:standalone?null:fragmentBuffer,presentationContext:binding.primerPresentationContext,presentationReceipt:binding.readPrimerPresentationReceipt(input),isPresentationCurrent:binding.isPrimerPresentationCurrent,onChange:(text,isCurrent,metadata)=>{const publish=()=>{if(inputScope.isCurrent()&&isCurrent()){writes++;return binding.edit(text,false,metadata);}return false;};return deferWrite?deferWrite(publish):publish();}};}});}finally{if(!retainActor)actor.retire();}}

const raw=' {"nodes":[{"id":"A","initial":0,"threshold":1,"cost":7,"meta":900719925474099312345},{"id":"B","initial":0,"threshold":1,"cost":3}],"edges":[],"steps":1,"target":{},"same":1,"same":2} ';
test('accepted empty target exposes deliberate membership actions through original full form',()=>fixture(raw,async f=>{
 assert.ok(f.env.nativeNodes().find(node=>node.props['aria-label']==='Final target node'),'existing supplied nodes need a visible target chooser');
 assert.ok(f.button('Add final-state requirement'));
 assert.equal(f.input,raw);assert.equal(f.writes,0);
}));

const control=(f,label)=>f.env.nativeNodes().find(node=>node.props['aria-label']===label);
const choose=async(f,node,state)=>{await act(async()=>control(f,'Final target node').props.onChange({target:{value:String(node)}}));await act(async()=>control(f,'New required final state').props.onChange({target:{value:state}}));};
test('explicit add zero, remove and add one retain unfinished cost and exact original bytes',()=>fixture(raw,async f=>{
 await act(async()=>f.field('nodes:cost').props.onChange({target:{value:'-'}}));
 await choose(f,1,'0');assert.equal(f.writes,0);assert.equal(f.button('Add final-state requirement').props.disabled,false);
 await act(async()=>f.button('Add final-state requirement').props.onClick());assert.equal(f.input,raw.replace('"target":{}','"target":{"B":0}'));assert.equal(f.field('nodes:cost').props.value,'-');assert.equal(f.writes,1);assert.equal(control(f,'New required final state').props.value,'');
 await act(async()=>f.button('Remove selected final-state requirement').props.onClick());assert.equal(f.input,raw);assert.equal(f.field('nodes:cost').props.value,'-');assert.equal(f.writes,2);
 await choose(f,1,'1');await act(async()=>f.button('Add final-state requirement').props.onClick());assert.equal(JSON.parse(f.input).target.B,1);assert.equal(f.writes,3);
 assert.equal(f.env.nativeNodes().some(node=>node.tag==='button'&&/Run optimization|Apply/.test(chromeText(node))),false);
}));
test('unfinished existing target values fence membership and stale same-source callbacks',()=>fixture(raw.replace('"target":{}','"target":{"A":1}'),async f=>{
 await choose(f,1,'0');const oldAdd=f.button('Add final-state requirement').props.onClick,oldRemove=f.button('Remove selected final-state requirement').props.onClick;
 await act(async()=>f.field('target:$value').props.onChange({target:{value:'-'}}));assert.equal(f.button('Add final-state requirement').props.disabled,true);assert.equal(f.button('Remove selected final-state requirement').props.disabled,true);
 await act(async()=>{oldAdd();oldRemove();f.button('Add final-state requirement').props.onClick();f.button('Remove selected final-state requirement').props.onClick();});assert.equal(f.writes,0);assert.deepEqual(JSON.parse(f.input).target,{A:1});
 await act(async()=>f.field('target:$value').props.onKeyDown({key:'Escape',preventDefault(){},stopPropagation(){}}));assert.equal(f.button('Add final-state requirement').props.disabled,false);
 await act(async()=>f.button('Add final-state requirement').props.onClick());assert.deepEqual(JSON.parse(f.input).target,{A:1,B:0});assert.equal(f.writes,1);
}));
test('incomplete choice never supplies a default, already required target is not overwritten',()=>fixture(raw.replace('"target":{}','"target":{"A":1}'),async f=>{
 assert.equal(control(f,'Final target node').props.value,'');assert.equal(control(f,'New required final state').props.value,'');assert.equal(f.button('Add final-state requirement').props.disabled,true);
 await choose(f,0,'0');assert.equal(f.button('Add final-state requirement').props.disabled,true);await act(async()=>f.button('Add final-state requirement').props.onClick());assert.equal(f.writes,0);assert.deepEqual(JSON.parse(f.input).target,{A:1});
 await act(async()=>f.button('Discard final target choice').props.onClick());assert.equal(control(f,'Final target node').props.value,'');assert.equal(control(f,'New required final state').props.value,'');
}));
test('all supplied node pages and unsupported identity recovery remain available',async()=>{
 const nodes=Array.from({length:21},(_,i)=>({id:'node'+i,initial:0,threshold:1}));nodes[0]={id:null};
 await fixture(JSON.stringify({nodes,edges:[],target:{}}),async f=>{
  await choose(f,0,'1');assert.equal(f.button('Add final-state requirement').props.disabled,true);assert.ok(control(f,'Final target node'));
  await act(async()=>f.button('Next final target nodes').props.onClick());assert.equal(control(f,'Final target node').props.value,'20');await act(async()=>f.button('Add final-state requirement').props.onClick());assert.deepEqual(JSON.parse(f.input).target,{node20:1});assert.equal(JSON.parse(f.input).nodes[0].id,null);
  await f.external('{"nodes":[{"id":"B","threshold":1}],"target":{}}');assert.equal(control(f,'Final target node').props.value,'');await choose(f,0,'0');await act(async()=>f.button('Add final-state requirement').props.onClick());assert.deepEqual(JSON.parse(f.input).target,{B:0});
 });
});
test('source replacement, readOnly and actor changes retire held target membership delegates',()=>fixture(raw,async f=>{
 await choose(f,0,'1');const held=f.button('Add final-state requirement').props.onClick;
 const source={genome:'custom',chrom:'SIMULATED',sequenceRevision:'r1',workingSequence:'AACCGG'};
 await f.render({sourceContext:{...source,sequenceRevision:'r2'}});await f.render({sourceContext:source});await act(async()=>held());assert.equal(f.writes,0);
 await choose(f,0,'1');const current=f.button('Add final-state requirement').props.onClick;await f.render({readOnly:true});await act(async()=>current());await f.render({readOnly:false,userId:'different-actor'});await act(async()=>current());assert.equal(f.writes,0);assert.equal(f.input,raw);
}));
test('deferred original writer cannot publish after source retirement',async()=>{
 let publish;await fixture(raw,async f=>{await choose(f,0,'1');await act(async()=>f.button('Add final-state requirement').props.onClick());assert.ok(publish);assert.equal(f.writes,0);await f.render({sourceContext:{genome:'custom',chrom:'SIMULATED',sequenceRevision:'r2',workingSequence:'AACCGG'}});await act(async()=>publish());assert.equal(f.writes,0);assert.equal(f.input,raw);},{deferWrite:next=>{publish=next;}});
});
test('actual unmount retires held membership even while the verified actor remains available',async()=>{
 let held,actor,read;try{await fixture(raw,async f=>{actor=f.actor;await choose(f,0,'1');held=f.button('Add final-state requirement').props.onClick;read=()=>({input:f.input,writes:f.writes});},{retainActor:true});assert.equal(workspaceFieldStore.actorAvailable('regulatory-target'),true);held();assert.deepEqual(read(),{input:raw,writes:0});}finally{actor?.retire();}
});

test('actual pending registry blocks unmatched choice and writer ACK cannot clear newer fragments',async()=>{
 let publish;await fixture(raw,async f=>{
  await choose(f,0,'1');assert.equal(f.pendingCount,1);await act(async()=>f.button('Add final-state requirement').props.onClick());assert.ok(publish);assert.equal(f.writes,0);
  await act(async()=>f.field('nodes:cost').props.onChange({target:{value:'-'}}));await act(async()=>control(f,'New required final state').props.onChange({target:{value:'0'}}));
  await act(async()=>publish());assert.equal(f.writes,1);assert.deepEqual(JSON.parse(f.input).target,{A:1});assert.equal(f.field('nodes:cost').props.value,'-');assert.equal(control(f,'New required final state').props.value,'0');assert.equal(f.pendingCount,2);
  await act(async()=>f.button('Discard final target choice').props.onClick());assert.equal(f.pendingCount,1);assert.equal(f.field('nodes:cost').props.value,'-');
 },{deferWrite:next=>new Promise(resolve=>{publish=()=>resolve(next());})});
});
