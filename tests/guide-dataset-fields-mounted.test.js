import test from 'node:test';import assert from 'node:assert/strict';import {act} from 'react';import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {pressNumeric} from './helpers/numeric-keyboard-events.js';
async function fixture(run){const actor=createVerifiedToolActor('dataset-actor'),changes=[],raw='{"targets":[{"id":"a","coverage":1}],"candidates":['+Array.from({length:51},(_,index)=>'{"id":"g'+index+'","offTarget":0.1,"unknown":9007199254740993}').join(',')+']}';
 const props={kind:'crispr',input:raw,userId:'dataset-actor',sourceContext:{genome:'custom',chrom:'SIMULATED',sequenceRevision:'r1',workingSequence:'AACCGG'},inputScope:{owner:{},isCurrent:()=>true},onChange:text=>changes.push(text)};
 try{await mountedChrome('GuideDatasetFields',props,async f=>{const nodes=()=>f.env.nativeNodes(),field=key=>nodes().find(node=>node.props['data-guide-row-field']===key),button=name=>nodes().find(node=>node.tag==='button'&&chromeText(node)===name),click=async name=>act(async()=>button(name).props.onClick());await run({...f,props,raw,changes,nodes,field,button,click,change:async(key,value)=>act(async()=>field(key).props.onChange({target:{value}}))});});}finally{actor.retire();}}
for(const [key,value,later]of [['targets:coverage','2','3'],['candidates:efficiency','0.7','0.8'],['candidates:offTarget','0.2','0.3']])test('actual guide '+key+' numeric keys update exact field and retain invalid/stale drafts safely',()=>fixture(async f=>{
 await f.change(key,value);assert.deepEqual(await pressNumeric(f.field(key),{key:'Enter'}),{prevented:1,stopped:1});assert.equal(f.changes.length,1);assert.ok(f.changes[0].includes('"unknown":9007199254740993'));
 await f.render({input:f.changes[0]});await f.change(key,'-');await pressNumeric(f.field(key),{key:'Enter'});assert.equal(f.changes.length,1);assert.equal(f.field(key).props.value,'-');assert.ok(f.nodes().some(node=>node.props.role==='alert'));
 for(const event of [{key:'Enter',isComposing:true},{key:'Enter',nativeEvent:{isComposing:true}},{key:'Enter',keyCode:229},{key:'Enter',metaKey:true},{key:'Escape',ctrlKey:true}])assert.deepEqual(await pressNumeric(f.field(key),event),{prevented:0,stopped:0});
 await pressNumeric(f.field(key),{key:'Escape'});assert.equal(f.field(key).props.value,value);await f.change(key,value);const stale=f.field(key).props.onKeyDown;await f.change(key,later);assert.deepEqual(await pressNumeric(f.field(key),{key:'Enter'},stale),{prevented:0,stopped:0});assert.equal(f.changes.length,1);
 const retained=f.field(key).props.onKeyDown;await f.render({readOnly:true});await pressNumeric(f.field(key),{key:'Enter'},retained);assert.equal(f.changes.length,1);
}));
test('actual paged candidate surface reaches tail with every original row retained and one explicit score update',()=>fixture(async f=>{
 const select=()=>f.nodes().find(node=>node.props['data-guide-dataset']==='candidates');assert.equal(select().props.value,'0');assert.equal(f.nodes().filter(node=>node.tag==='option'&&String(chromeText(node)).includes('g')).length,20);
 await f.click('Next candidates page');await f.click('Next candidates page');assert.equal(select().props.value,'40');await act(async()=>select().props.onChange({target:{value:'50'}}));
 await f.change('candidates:offTarget','-');assert.equal(f.changes.length,0);await f.click('Update candidate off-target score');assert.equal(f.changes.length,0);assert.ok(f.nodes().some(node=>node.props.role==='alert'));
 await f.change('candidates:offTarget','0.7');await f.click('Update candidate off-target score');assert.equal(f.changes.length,1);assert.equal(JSON.parse(f.changes[0]).candidates.length,51);assert.equal(JSON.parse(f.changes[0]).candidates[50].offTarget,0.7);assert.equal(JSON.parse(f.changes[0]).candidates[49].offTarget,0.1);assert.ok(f.changes[0].includes('9007199254740993'));
}));
test('target coverage stays a local draft until explicit update and original scope retirement denies stale callbacks',()=>fixture(async f=>{
 await f.change('targets:coverage','2');assert.equal(f.changes.length,0);const old=f.button('Update target coverage').props.onClick;await f.render({inputScope:{owner:{},isCurrent:()=>true}});await act(async()=>old());assert.equal(f.changes.length,0);
 await f.change('targets:coverage','3');await f.click('Update target coverage');assert.equal(JSON.parse(f.changes[0]).targets[0].coverage,3);assert.equal(JSON.parse(f.changes[0]).candidates.length,51);
 await f.render({readOnly:true});assert.ok(f.nodes().filter(node=>node.tag==='fieldset').every(node=>node.props.disabled));
}));
test('original row inputs have concise exact names and linked scientific descriptions',()=>fixture(async f=>{
 for(const [key,label,description]of [['targets:coverage','Required guides for this target',/Omitted object coverage uses 1/],['candidates:efficiency','Supplied efficiency score',/not validated measurements/],['candidates:offTarget','Supplied off-target score',/do not establish genome-wide specificity/]]){
  const input=f.field(key);assert.equal(input.props['aria-label'],label);const linked=f.nodes().filter(node=>node.props.id===input.props['aria-describedby']);assert.equal(linked.length,1);assert.match(chromeText(linked[0]),description);
 }
 assert.equal(f.changes.length,0);
}));
