import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';

function data(length=16384){const records=Array.from({length},(_,index)=>({id:'SIMULATED-'+index,name:'SIMULATED original '+index,start:32,end:40,strand:'+',source:null,sourceVersion:null,unknown:{original:index}}));if(length>32){records[31]=records[0];records[32]=records[0];}return {records,selection:{id:'SIMULATED-summary',name:'Observed records',details:{aggregation:{method:'overlapping-record-count',count:length,originalFeatures:records},unknownSummary:{original:true}}}};}
async function fixture(run,{length=16384,count=length,scopeProvided=true}={}){
 const input=data(length),exports=[],owner={};let current=true;
 const scope={owner,isCurrent:(selection,records)=>current&&selection===input.selection&&records===input.records};
 await mountedProviderUI('ObservedOriginalRecords.jsx',{...input,declaredCount:count,scope:scopeProvided?scope:null},{download:(...args)=>exports.push(args)},async f=>{
  const button=name=>f.find(node=>node.type==='button'&&text(node).replace(/\s+/g,' ').trim()===name),rows=()=>f.all(node=>node.type==='li'&&node.props['data-original-record-ordinal']);
  const open=async()=>f.act(async()=>f.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));
  await run({...f,...input,scope,owner,exports,button,rows,open,retire:()=>{current=false;},restore:()=>{current=true;}});
 });
}

test('closed originals are lazy;100-position pages/Last preserve duplicate occurrences and exact tail/export',()=>fixture(async f=>{
 let serializations=0;Object.defineProperty(f.records,'toJSON',{value(){serializations++;return this.slice();}});assert.equal(f.rows().length,0);assert.equal(serializations,0);await f.open();assert.equal(f.rows().length,100);assert.equal(serializations,0);assert.deepEqual(f.rows().slice(0,3).map(row=>row.props['data-original-record-ordinal']),[1,2,3]);assert.ok(f.records[31]===f.records[32]);
 await f.act(async()=>f.button('Inspect original occurrence 32').props.onClick());assert.match(text(f.state.tree),/Original occurrence\s+32/);assert.match(text(f.state.tree),/"original": 0/);assert.equal(serializations,0);
 const oldNext=f.button('Next original records').props.onClick;await f.act(async()=>f.button('Last original records').props.onClick());assert.equal(f.rows().length,84);assert.equal(f.rows()[0].props['data-original-record-ordinal'],16301);assert.equal(f.rows().at(-1).props['data-original-record-ordinal'],16384);await f.act(async()=>oldNext());assert.equal(f.rows()[0].props['data-original-record-ordinal'],16301,'retired page callback cannot replace current page');await f.act(async()=>f.button('Inspect original occurrence 16384').props.onClick());assert.match(text(f.state.tree),/"original": 16383/);assert.equal(serializations,0);
 await f.act(async()=>f.button('Export retained original records (JSON)').props.onClick());assert.equal(serializations,1);assert.equal(f.exports.length,1);const [name,raw,mime]=f.exports[0],exported=JSON.parse(raw);assert.equal(name,'biolens-retained-original-records.json');assert.equal(mime,'application/json');assert.equal(exported.originalRecords.length,16384);assert.ok(exported.originalRecords.every((record,index)=>record.id===f.records[index].id&&record.unknown.original===f.records[index].unknown.original));assert.deepEqual(exported.summary.details.unknownSummary,{original:true});assert.equal('originalFeatures'in exported.summary.details.aggregation,false);assert.ok(f.records[31]===f.records[32]);
}));

test('unknown provenance and summary-count mismatch permit current-owned read-only inspection with honest completeness',()=>fixture(async f=>{
 assert.match(text(f.state.tree),/count:\s+Unavailable/);assert.match(text(f.state.tree),/Completeness is unavailable/);await f.open();assert.equal(f.rows().length,3);assert.match(text(f.state.tree),/source\s+Unavailable/);await f.act(async()=>f.button('Inspect original occurrence 1').props.onClick());assert.match(text(f.state.tree),/"source": null/);assert.equal(f.exports.length,0);
},{length:3,count:null}));

test('empty attached originals do not imply biological absence; absent lifetime has explanation only',async()=>{
 await fixture(async f=>{await f.open();assert.equal(f.rows().length,0);assert.match(text(f.state.tree),/does not establish biological absence/);assert.equal(f.button('Last original records').props.disabled,true);},{length:0,count:7});
 await fixture(async f=>{assert.equal(f.find(node=>node.type==='details'),undefined);assert.match(text(f.state.tree),/require a current inspection context/);assert.equal(f.exports.length,0);},{length:3,scopeProvided:false});
});

test('same-owner latest guard change denies retained actions; selection/source/owner ABA and unmount retire all old exports',()=>fixture(async f=>{
 await f.open();const oldExport=f.button('Export retained original records (JSON)').props.onClick,oldLast=f.button('Last original records').props.onClick;f.retire();await f.act(async()=>{await oldExport();oldLast();});assert.equal(f.exports.length,0);
 const other=data(2),otherScope={owner:{},isCurrent:()=>true};await f.render({...other,declaredCount:2,scope:otherScope});assert.equal(f.rows().length,0);await f.act(async()=>{await oldExport();oldLast();});assert.equal(f.exports.length,0);
 f.restore();await f.render({selection:f.selection,records:f.records,declaredCount:f.records.length,scope:{owner:f.owner,isCurrent:f.scope.isCurrent}});assert.equal(f.rows().length,0);await f.open();await f.act(async()=>oldExport());assert.equal(f.exports.length,0);const retired=f.button('Export retained original records (JSON)').props.onClick;await f.render({scope:{owner:f.owner,isCurrent:()=>false}});await f.act(async()=>retired());assert.equal(f.exports.length,0);
}));

test('same-owner callback refresh preserves page; shrink persists clamp and later growth cannot resurrect old page',()=>fixture(async f=>{
 await f.open();await f.act(async()=>f.button('Last original records').props.onClick());await f.render({scope:{owner:f.owner,isCurrent:f.scope.isCurrent}});assert.equal(f.rows()[0].props['data-original-record-ordinal'],16301);
 f.records.splice(101);await f.render({});assert.equal(f.rows()[0].props['data-original-record-ordinal'],101);f.records.push(...data(149).records);await f.render({});assert.equal(f.rows()[0].props['data-original-record-ordinal'],101);assert.equal(f.rows().length,100);
}));

test('actual unmounted original-export callback is inert',async()=>{
 const input=data(2),exports=[],scope={owner:{},isCurrent:()=>true};let retained;
 await mountedProviderUI('ObservedOriginalRecords.jsx',{...input,declaredCount:2,scope},{download:(...args)=>exports.push(args)},async f=>{await f.act(async()=>f.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));retained=f.find(node=>node.type==='button'&&text(node)==='Export retained original records (JSON)').props.onClick;});await act(async()=>retained());assert.deepEqual(exports,[]);
});

test('malformed explicit record metadata/export fail locally without discarding originals or crashing the list',()=>fixture(async f=>{
 f.records[1].circular=f.records[1];await f.open();await f.act(async()=>f.button('Inspect original occurrence 2').props.onClick());assert.match(text(f.state.tree),/Original metadata could not be displayed/);assert.equal(f.rows().length,3);await f.act(async()=>f.button('Export retained original records (JSON)').props.onClick());assert.equal(f.exports.length,0);assert.equal(f.records[1].circular,f.records[1]);
},{length:3}));

test('retirement during explicit JSON serialization prevents download after the last current-owner check',()=>fixture(async f=>{
 await f.open();Object.defineProperty(f.records,'toJSON',{value(){f.retire();return this.slice();}});await f.act(async()=>f.button('Export retained original records (JSON)').props.onClick());assert.equal(f.exports.length,0);
},{length:3}));
