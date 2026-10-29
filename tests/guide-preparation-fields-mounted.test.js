import test from 'node:test';import assert from 'node:assert/strict';import {act,useState,useMemo,useRef,useInsertionEffect} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
async function fixture(run,kind='crispr'){
 const actor=createVerifiedToolActor('guide-form-actor'),changes=[],sourceContext={genome:'custom',chrom:'SIMULATED',start:100,sequenceRevision:'r1',workingSequence:'AACCGG',selection:{start:0,end:6}};
 const props={kind,input:'{ "maxGuides":96, "unknown":{"large":9007199254740993}, "targets":["a"], "candidates":[] }',owner:{},userId:'guide-form-actor',sourceContext,inputScope:{owner:{},isCurrent:()=>true},onChange:text=>changes.push(text)};
 try{await mountedChrome('GuidePreparationFields',props,async f=>{const field=key=>f.env.nativeNodes().find(node=>node.props['data-guide-field']===key),button=()=>f.env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)==='Update guide inputs');await run({...f,props,changes,actor,field,button,change:async(key,value)=>act(async()=>field(key).props.onChange({target:{value}})),update:async()=>act(async()=>button().props.onClick())});});}finally{actor.retire();}
}
test('actual guide form keeps partial text local and explicit update changes only deliberate input fields',()=>fixture(async f=>{
 assert.equal(f.changes.length,0);await f.change('maxGuides','-');assert.equal(f.field('maxGuides').props.value,'-');assert.equal(f.changes.length,0);await f.update();assert.equal(f.changes.length,0);assert.ok(f.env.nativeNodes().some(node=>node.props.role==='alert'));
 await f.change('maxGuides','3e0');await f.change('gcMin','0.2');assert.equal(f.changes.length,0);await f.update();assert.equal(f.changes.length,1);assert.ok(f.changes[0].includes('9007199254740993'));assert.deepEqual(JSON.parse(f.changes[0]).targets,['a']);assert.equal(JSON.parse(f.changes[0]).maxGuides,3);assert.equal(JSON.parse(f.changes[0]).gcMin,0.2);assert.equal(f.env.nativeNodes().some(node=>node.tag==='button'&&/Run|Apply/.test(chromeText(node))),false);
}));
test('actual callbacks cannot cross input owner source or actor retirement and source ABA',()=>fixture(async f=>{
 await f.change('maxGuides','7');const old=f.button().props.onClick;await f.render({owner:{}});await act(async()=>old());assert.equal(f.changes.length,0);await f.render({owner:f.props.owner});await act(async()=>old());assert.equal(f.changes.length,0);
 await f.change('maxGuides','8');const beforeMutation=f.button().props.onClick;f.props.sourceContext.sequenceRevision='r2';await act(async()=>beforeMutation());assert.equal(f.changes.length,0);
 await f.render({sourceContext:{...f.props.sourceContext,sequenceRevision:'r3'}});await f.change('maxGuides','9');const retired=f.button().props.onClick;f.actor.retire();await act(async()=>retired());assert.equal(f.changes.length,0);
}));
test('mode controls and readonly preserve arbitrary input without borrowing a different guide mode',()=>fixture(async f=>{
 assert.ok(f.field('populationCoverage'));assert.equal(f.field('lambda'),undefined);await f.change('populationCoverage','0.9');const update=f.button().props.onClick;
 await f.render({kind:'minimal-guides'});await act(async()=>update());assert.equal(f.changes.length,0);assert.equal(f.field('populationCoverage'),undefined);assert.equal(f.field('lambda'),undefined);
 await f.render({readOnly:true});assert.equal(f.button().props.disabled,true);await f.update();assert.equal(f.changes.length,0);
 await f.render({readOnly:false,userId:'different-actor'});assert.equal(f.button().props.disabled,true);assert.equal(f.env.nativeNodes().find(node=>node.tag==='fieldset').props.disabled,true);
},'population-crispr'));


test('opaque standalone controlled echo cannot adopt prior drafts without original parent receipt',async()=>{
 const actor=createVerifiedToolActor('guide-controlled-actor'),owner={},sourceContext={genome:'custom',chrom:'SIMULATED',workingSequence:'AACCGG'},original='{ "maxGuides":96, "spacing":100, "unknown":9007199254740993 }';let current,changes=0;
 try{await mountedChrome('GuidePreparationFields',{kind:'crispr',owner,userId:'guide-controlled-actor',sourceContext},async f=>{const field=key=>f.env.nativeNodes().find(node=>node.props['data-guide-field']===key);await act(async()=>field('spacing').props.onChange({target:{value:'-'}}));await act(async()=>field('maxGuides').props.onChange({target:{value:'3e0'}}));const node=field('maxGuides');await act(async()=>node.props.onKeyDown({key:'Enter',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}}));assert.equal(current,original.replace('"maxGuides":96','"maxGuides":3'));assert.equal(changes,1);assert.equal(field('spacing').props.value,'100');assert.equal(field('maxGuides').props.value,'3');assert.ok(f.env.nativeNodes().some(node=>node.props.role==='status'&&chromeText(node).includes('other numeric drafts are retained')));},{useProps:props=>{const [input,setInput]=useState(original),inputOwner=useMemo(()=>({}),[input]),committed=useRef(null);useInsertionEffect(()=>{committed.current=inputOwner;return()=>{if(committed.current===inputOwner)committed.current=null;};},[inputOwner]);current=input;return {...props,input,inputScope:{owner:inputOwner,isCurrent:()=>committed.current===inputOwner},onChange:(text,isCurrent)=>{if(isCurrent()&&committed.current===inputOwner){changes++;setInput(text);}}};}});}finally{actor.retire();}
});
