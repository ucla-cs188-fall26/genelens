import test from 'node:test';
import assert from 'node:assert/strict';
import {projectIntervals} from '../src/track-projection.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import React,{act,useRef,useLayoutEffect} from 'react';
import {useOriginalRecordsScope} from '../src/use-original-records-scope.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {initialState,applyAction} from '../shared/model.js';

// Distinct native tags must have distinct React host types. Otherwise switching
// the actual leaf's explanatory p into details reuses the p host test identity.
function taggedHost(){
 const types=new Map(),nodes=new Set();
 function native(tag){if(!types.has(tag))types.set(tag,function Native(props){const ref=useRef(null);if(!ref.current)ref.current={tag};const node=ref.current;node.props=props;useLayoutEffect(()=>{nodes.add(node);return()=>nodes.delete(node);},[]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});return types.get(tag);}
 return {create:(type,props,...children)=>React.createElement(typeof type==='string'?native(type):type,props,...children),snapshot:()=>({children:[...nodes].map(node=>({type:node.tag,props:node.props}))}),get nodes(){return [...nodes];}};
}

test('actual density-summary Inspector does not eagerly stringify all16384 original occurrences on arrival',async()=>{
 const records=Array.from({length:16384},(_,index)=>({id:'SIMULATED-original-'+index,name:'SIMULATED original '+index,start:32,end:40,strand:'+',source:'SIMULATED',sourceVersion:'SIMULATED-v1'}));records[31]=records[0];records[32]=records[0];
 const summary=projectIntervals(records,0,96)[0],originals=summary.details.aggregation.originalFeatures;assert.equal(summary.details.aggregation.count,16384);assert.equal(originals.length,16384);assert.ok(originals.every((record,index)=>record===records[index]));assert.equal(originals[31],originals[32]);assert.equal(originals.at(-1).id,'SIMULATED-original-16383');
 let serializations=0;Object.defineProperty(originals,'toJSON',{value(){serializations++;return this.slice();}});
 const track={id:'SIMULATED-source',label:'SIMULATED saved source',kind:'custom',type:'bed',source:'SIMULATED',sourceVersion:'SIMULATED-v1',assembly:'custom',contig:'SIMULATED-inspector',features:records},selected={...summary,kind:track.kind,track:track.id},before=[...originals];
 await mountedChrome('WorkspaceInspector',{open:true,width:290,selected,tracks:[track],isLive:true,decode:value=>value,assembly:'custom',chrom:track.contig,annotationLibrary:[],sequenceLength:96,gcContent:'50.0',annotationCount:0,source:'SIMULATED',user:{id:'SIMULATED-actor',name:'SIMULATED actor'},peers:[]},async()=>{
  assert.ok(originals.every((record,index)=>record===before[index]),'arrival retains all original references/occurrences in their original order');
  assert.equal(serializations,0,'opening an Inspector must not serialize the entire retained original array before an explicit original-record disclosure/export');
 },{hostFactory:taggedHost});
});

test('actual Inspector composes owned bounded originals and reaches exact16384th occurrence without eager array serialization',async()=>{
 const records=Array.from({length:16384},(_,index)=>({id:'SIMULATED-original-'+index,name:'Original '+index,start:32,end:40,unknown:{value:index}})),summary=projectIntervals(records,0,96)[0],originals=summary.details.aggregation.originalFeatures;let serializations=0;Object.defineProperty(originals,'toJSON',{value(){serializations++;return this.slice();}});
 const selected={...summary,kind:'custom',track:'SIMULATED-track'},scope={owner:{},isCurrent:(snapshot,rows)=>snapshot===selected&&rows===originals},props={open:true,selected,originalRecordsScope:scope,tracks:[{id:selected.track,type:'bed',source:'SIMULATED',assembly:'custom',contig:'SIMULATED',features:records}],isLive:false,decode:value=>value,assembly:'custom',chrom:'SIMULATED',annotationLibrary:[],sequenceLength:96,gcContent:'50',annotationCount:0,source:'SIMULATED',user:{id:'actor',name:'SIMULATED actor'},peers:[]};
 await mountedChrome('WorkspaceInspector',props,async({all,render})=>{
  assert.equal(serializations,0);assert.equal(all.filter(node=>node.props['data-original-record-ordinal']).length,0);const details=all.find(node=>node.type==='details'&&node.props.open===false&&chromeText(node).includes('Original observed records'));assert.ok(details,JSON.stringify(all.filter(node=>node.type==='details').map(node=>({open:node.props.open,onToggle:typeof node.props.onToggle}))));await act(async()=>details.props.onToggle({currentTarget:{open:true}}));let nodes=await render({});assert.equal(nodes.filter(node=>node.props['data-original-record-ordinal']).length,100);const last=nodes.find(node=>node.type==='button'&&node.props.children==='Last original records');await act(async()=>last.props.onClick());nodes=await render({});const rows=nodes.filter(node=>node.props['data-original-record-ordinal']);assert.equal(rows.length,84);assert.ok(rows.some(node=>node.props['data-original-record-ordinal']===16384));assert.equal(serializations,0);
 },{hostFactory:taggedHost});
});

test('actual hook plus Inspector retain Last and open original metadata across neutral view and scale ACK',async()=>{
 const records=Array.from({length:201},(_,id)=>({id:String(id),start:1,end:2,source:null})),selected={id:'summary',kind:'custom',details:{aggregation:{count:201,originalFeatures:records}}},intent=createSelectionIntent(),owner={};
 const track={id:'source',type:'bigWig',source:'SIMULATED',sourceVersion:'v1',features:[]};let state=applyAction(initialState(),{type:'track',payload:track}),work={id:'work',state,initial:state,revision:0,events:[]};
 const append=(type,payload)=>{const event={id:'event-'+(work.revision+1),type,payload};work={...work,state:applyAction(work.state,event),revision:work.revision+1,events:[...work.events,event]};};
 const props={open:true,selected,tracks:[],isLive:false,decode:value=>value,annotationLibrary:[],sequenceLength:40,gcContent:'50',annotationCount:0,user:{id:'actor',name:'SIMULATED actor'},peers:[]};
 await mountedChrome('WorkspaceInspector',props,async({all,render})=>{
  const details=all.find(node=>node.type==='details'&&node.props.open===false&&chromeText(node).includes('Original observed records'));assert.ok(details);await act(async()=>details.props.onToggle({currentTarget:{open:true}}));let nodes=await render({});await act(async()=>nodes.find(node=>node.type==='button'&&node.props.children==='Last original records').props.onClick());nodes=await render({});assert.deepEqual(nodes.filter(node=>node.props['data-original-record-ordinal']).map(node=>node.props['data-original-record-ordinal']),[201]);
  await act(async()=>nodes.find(node=>node.type==='button'&&chromeText(node)==='Inspect original occurrence 201').props.onClick());append('view',{center:20});append('track',{...track,scaleLock:[-3,7],features:[{id:'materialized'}]});nodes=await render({});assert.deepEqual(nodes.filter(node=>node.props['data-original-record-ordinal']).map(node=>node.props['data-original-record-ordinal']),[201]);assert.ok(nodes.some(node=>node.type==='section'&&node.props['aria-label']==='Original occurrence 201'));
 },{hostFactory:taggedHost,useProps:props=>({...props,originalRecordsScope:useOriginalRecordsScope({owner,work,historyIndex:null,selected,selectionIntent:intent,readWork:()=>work,readHistory:()=>null,readSelected:()=>selected,isCurrent:()=>true})})});
});
