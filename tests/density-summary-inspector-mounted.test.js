import test from 'node:test';
import assert from 'node:assert/strict';
import {projectIntervals} from '../src/track-projection.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {act} from 'react';

test('actual density-summary Inspector does not eagerly stringify all16384 original occurrences on arrival',async()=>{
 const records=Array.from({length:16384},(_,index)=>({id:'SIMULATED-original-'+index,name:'SIMULATED original '+index,start:32,end:40,strand:'+',source:'SIMULATED',sourceVersion:'SIMULATED-v1'}));records[31]=records[0];records[32]=records[0];
 const summary=projectIntervals(records,0,96)[0],originals=summary.details.aggregation.originalFeatures;assert.equal(summary.details.aggregation.count,16384);assert.equal(originals.length,16384);assert.ok(originals.every((record,index)=>record===records[index]));assert.equal(originals[31],originals[32]);assert.equal(originals.at(-1).id,'SIMULATED-original-16383');
 let serializations=0;Object.defineProperty(originals,'toJSON',{value(){serializations++;return this.slice();}});
 const track={id:'SIMULATED-source',label:'SIMULATED saved source',kind:'custom',type:'bed',source:'SIMULATED',sourceVersion:'SIMULATED-v1',assembly:'custom',contig:'SIMULATED-inspector',features:records},selected={...summary,kind:track.kind,track:track.id},before=[...originals];
 await mountedChrome('WorkspaceInspector',{open:true,width:290,selected,tracks:[track],isLive:true,decode:value=>value,assembly:'custom',chrom:track.contig,annotationLibrary:[],sequenceLength:96,gcContent:'50.0',annotationCount:0,source:'SIMULATED',user:{id:'SIMULATED-actor',name:'SIMULATED actor'},peers:[]},async()=>{
  assert.ok(originals.every((record,index)=>record===before[index]),'arrival retains all original references/occurrences in their original order');
  assert.equal(serializations,0,'opening an Inspector must not serialize the entire retained original array before an explicit original-record disclosure/export');
 });
});

test('actual Inspector composes owned bounded originals and reaches exact16384th occurrence without eager array serialization',async()=>{
 const records=Array.from({length:16384},(_,index)=>({id:'SIMULATED-original-'+index,name:'Original '+index,start:32,end:40,unknown:{value:index}})),summary=projectIntervals(records,0,96)[0],originals=summary.details.aggregation.originalFeatures;let serializations=0;Object.defineProperty(originals,'toJSON',{value(){serializations++;return this.slice();}});
 const selected={...summary,kind:'custom',track:'SIMULATED-track'},scope={owner:{},isCurrent:(snapshot,rows)=>snapshot===selected&&rows===originals},props={open:true,selected,originalRecordsScope:scope,tracks:[{id:selected.track,type:'bed',source:'SIMULATED',assembly:'custom',contig:'SIMULATED',features:records}],isLive:false,decode:value=>value,assembly:'custom',chrom:'SIMULATED',annotationLibrary:[],sequenceLength:96,gcContent:'50',annotationCount:0,source:'SIMULATED',user:{id:'actor',name:'SIMULATED actor'},peers:[]};
 await mountedChrome('WorkspaceInspector',props,async({all,render})=>{
  assert.equal(serializations,0);assert.equal(all.filter(node=>node.props['data-original-record-ordinal']).length,0);const details=all.find(node=>node.type==='details'&&node.props.open===false);assert.ok(details);await act(async()=>details.props.onToggle({currentTarget:{open:true}}));let nodes=await render({});assert.equal(nodes.filter(node=>node.props['data-original-record-ordinal']).length,100);const last=nodes.find(node=>node.type==='button'&&node.props.children==='Last original records');await act(async()=>last.props.onClick());nodes=await render({});const rows=nodes.filter(node=>node.props['data-original-record-ordinal']);assert.equal(rows.length,84);assert.ok(rows.some(node=>node.props['data-original-record-ordinal']===16384));assert.equal(serializations,0);
 });
});
