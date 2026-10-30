import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useRef,useLayoutEffect} from 'react';
import {useOriginalRecordsScope} from '../src/use-original-records-scope.js';
import {initialState} from '../shared/model.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

function taggedHost(){const types=new Map(),nodes=new Set();function native(tag){if(!types.has(tag))types.set(tag,function Host(props){const ref=useRef({tag});ref.current.props=props;useLayoutEffect(()=>{nodes.add(ref.current);return()=>nodes.delete(ref.current);},[]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});return types.get(tag);}return {create:(type,props,...children)=>React.createElement(typeof type==='string'?native(type):type,props,...children),snapshot:()=>({children:[...nodes].map(node=>({type:node.tag,props:node.props}))}),get nodes(){return [...nodes];}};}

test('actual WorkspaceInspector arrival does not serialize whole original nested metadata behind clipped pixels',async()=>{
 let serialized=0;const original=Array.from({length:1001},(_,index)=>({ordinal:index,unknown:{exact:'original-'+index}}));
 Object.defineProperty(original,'toJSON',{value(){serialized++;return this.slice();}});
 const selected={id:'original',name:'SIMULATED original',start:0,end:10,details:{original,untouched:false}};
 await mountedChrome('WorkspaceInspector',{open:true,selected,tracks:[],isLive:false,decode:value=>value,assembly:'custom',chrom:'SIMULATED',annotationLibrary:[],sequenceLength:40,gcContent:'50',annotationCount:0,user:{id:'actor',name:'SIMULATED actor'},peers:[]},async()=>{
  assert.equal(serialized,0);assert.equal(selected.details.original,original);assert.equal(original.length,1001);
 },{hostFactory:taggedHost});
});

test('actual original navigator reaches last1001 occurrence and exact long string chunks without serialization',async()=>{
 let serialized=0;const rows=Array.from({length:1001},(_,i)=>({ordinal:i})),long='A'.repeat(2048)+'TAIL';Object.defineProperty(rows,'toJSON',{value(){serialized++;return [];}});
 const value={rows,long,zero:0,no:false,empty:'',nil:null},selection={};
 await mountedChrome('OriginalMetadataInspection',{selection,value},async({all,render})=>{
  let nodes=all;assert.equal(nodes.some(node=>node.props['data-original-metadata-index']!==undefined),false);
  await act(async()=>nodes.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));nodes=await render({});
  const button=text=>nodes.find(node=>node.type==='button'&&chromeText(node)===text);
  await act(async()=>button('Inspect rows').props.onClick());nodes=await render({});assert.equal(nodes.filter(node=>node.props['data-original-metadata-index']!==undefined).length,100);
  await act(async()=>button('Last metadata page').props.onClick());nodes=await render({});assert.equal(nodes.filter(node=>node.props['data-original-metadata-index']!==undefined).length,1);assert.ok(button('Inspect 1000'));
  await act(async()=>button('Metadata root').props.onClick());nodes=await render({});await act(async()=>button('Inspect long').props.onClick());nodes=await render({});assert.ok(nodes.some(node=>node.type==='pre'&&chromeText(node)==='A'.repeat(2047)));
  await act(async()=>button('Next metadata page').props.onClick());nodes=await render({});assert.ok(nodes.some(node=>node.type==='pre'&&chromeText(node)==='ATAIL'));assert.equal(serialized,0);assert.equal(value.rows,rows);
 },{hostFactory:taggedHost});
});

test('actual original navigator retires literal handlers on selection ABA and hidden state; reentrant predicate cannot adopt',async()=>{
 const selection={},value={original:1};let allowed=true,reenter;const isCurrent=()=>{reenter?.();return allowed;};
 await mountedChrome('OriginalMetadataInspection',{selection,value,isCurrent},async({all,render})=>{
  const old=all.find(node=>node.type==='details').props.onToggle;
  await render({selection:{}});await render({selection});await act(async()=>old({currentTarget:{open:true}}));let nodes=await render({});assert.equal(nodes.find(node=>node.type==='details').props.open,false);
  const current=nodes.find(node=>node.type==='details').props.onToggle;allowed=false;await act(async()=>current({currentTarget:{open:true}}));nodes=await render({});assert.equal(nodes.find(node=>node.type==='details').props.open,false);
  allowed=true;await render({enabled:false});await act(async()=>current({currentTarget:{open:true}}));nodes=await render({enabled:true});assert.equal(nodes.find(node=>node.type==='details').props.open,false);
  reenter=()=>{allowed=false;};await act(async()=>nodes.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));nodes=await render({});assert.equal(nodes.find(node=>node.type==='details').props.open,false);
 },{hostFactory:taggedHost});
});

test('actual navigator preserves scalar type distinctions full key chunks and unknown fields without accessor calls',async()=>{
 const key='K'.repeat(2048)+'END',value={zero:0,negativeZero:-0,no:false,empty:'',nil:null,unknown:'unchanged',[key]:'full key value'};let getters=0;
 Object.defineProperty(value,'accessor',{enumerable:true,get(){getters++;return 'not original JSON';}});
 await mountedChrome('OriginalMetadataInspection',{selection:{},value},async({all,render})=>{
  let nodes=all;const click=async text=>{await act(async()=>nodes.find(node=>node.type==='button'&&chromeText(node)===text).props.onClick());nodes=await render({});};
  await act(async()=>nodes.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));nodes=await render({});
  for(const [name,type,text]of [['zero','number','0'],['negativeZero','number','-0'],['no','boolean','false'],['empty','string',''],['nil','null','null'],['unknown','string','unchanged']]){
   await click('Inspect '+name);assert.ok(nodes.some(node=>node.props.role==='status'&&chromeText(node).includes('Type: '+type)));assert.ok(nodes.some(node=>node.type==='pre'&&chromeText(node)===text));await click('Metadata root');
  }
  const longButton=nodes.find(node=>node.type==='button'&&chromeText(node).startsWith('Inspect KKK'));await act(async()=>longButton.props.onClick());nodes=await render({});await click('Next field-name chunk');assert.ok(nodes.some(node=>node.type==='pre'&&chromeText(node)==='KEND'));await click('Metadata root');await click('Inspect accessor');assert.equal(getters,0);assert.ok(nodes.some(node=>chromeText(node).includes('no getter was called')));
  assert.equal(value.unknown,'unchanged');assert.equal(Object.is(value.negativeZero,-0),true);
 },{hostFactory:taggedHost});
});

test('deep originals retain every parent without rendering unbounded breadcrumb controls',async()=>{
 let value={terminal:'original'};for(let i=0;i<12;i++)value={next:value};
 await mountedChrome('OriginalMetadataInspection',{selection:{},value},async({all,render})=>{
  let nodes=all;await act(async()=>nodes.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));nodes=await render({});
  for(let i=0;i<12;i++){await act(async()=>nodes.find(node=>node.type==='button'&&chromeText(node)==='Inspect next').props.onClick());nodes=await render({});}
  assert.equal(nodes.filter(node=>node.type==='button'&&chromeText(node)==='next').length<=8,true);assert.ok(nodes.some(node=>chromeText(node).includes('12 levels')));
  await act(async()=>nodes.find(node=>node.type==='button'&&chromeText(node)==='Parent metadata value').props.onClick());nodes=await render({});assert.ok(nodes.some(node=>node.type==='button'&&chromeText(node)==='Inspect next'));
 },{hostFactory:taggedHost});
});

for(const kind of ['value','key'])test('actual original metadata '+kind+' chunks never split a supplied paired Unicode scalar',async()=>{
 const text='A'.repeat(2047)+'\uD83D\uDE00'+'TAIL',value=kind==='value'?{original:text}:{[text]:'value'};
 await mountedChrome('OriginalMetadataInspection',{selection:{},value},async({all,render})=>{
  let nodes=all;await act(async()=>nodes.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));nodes=await render({});
  const target=nodes.find(node=>node.type==='button'&&(kind==='value'?chromeText(node)==='Inspect original':chromeText(node).startsWith('Inspect AAA')));await act(async()=>target.props.onClick());nodes=await render({});
  const first=nodes.find(node=>node.type==='pre'&&chromeText(node).startsWith('AAA'));assert.ok(first);const a=chromeText(first);assert.equal(/[\uD800-\uDBFF]$/.test(a),false,'first visible chunk must not end with half of supplied emoji');
  await act(async()=>nodes.find(node=>node.type==='button'&&chromeText(node)===(kind==='value'?'Next metadata page':'Next field-name chunk')).props.onClick());nodes=await render({});
  const second=nodes.find(node=>node.type==='pre'&&chromeText(node).endsWith('TAIL'));assert.ok(second);const b=chromeText(second);assert.equal(/^[\uDC00-\uDFFF]/.test(b),false);assert.equal(a+b,text);assert.ok(a.length<=2048&&b.length<=2048);
 },{hostFactory:taggedHost});
});


test('actual selected-owner retirement invalidates an earlier open observation; only current toggle opens successor',async()=>{
 const selectionA={},selectionB={},valueA={transcriptId:'A'},valueB={transcriptId:'B'};
 await mountedChrome('OriginalMetadataInspection',{selection:selectionA,value:valueA},async({all,render})=>{
  await act(async()=>all.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));let nodes=await render({});const earlierOpen=nodes.find(node=>node.type==='details').props.open,oldToggle=nodes.find(node=>node.type==='details').props.onToggle;assert.equal(earlierOpen,true);assert.ok(nodes.some(node=>node.type==='button'&&chromeText(node)==='Metadata root'));
  nodes=await render({selection:selectionB,value:valueB});assert.equal(nodes.find(node=>node.type==='details').props.open,false);assert.equal(nodes.some(node=>node.type==='button'&&chromeText(node)==='Metadata root'),false,'old open observation cannot certify successor rendered body');
  await act(async()=>oldToggle({currentTarget:{open:true}}));nodes=await render({});assert.equal(nodes.find(node=>node.type==='details').props.open,false,'retired user callback cannot open successor');
  const current=nodes.find(node=>node.type==='details').props.onToggle;await act(async()=>current({currentTarget:{open:true}}));nodes=await render({});assert.equal(nodes.find(node=>node.type==='details').props.open,true);assert.ok(nodes.some(node=>node.type==='button'&&chromeText(node)==='Metadata root'));assert.ok(nodes.some(node=>node.type==='button'&&chromeText(node)==='Inspect transcriptId'));assert.ok(nodes.some(node=>node.type==='code'&&chromeText(node)==='B'));
 },{hostFactory:taggedHost});
});

for(const hasDetails of [false,true])test('Inspector exposes exact provenance with '+(hasDetails?'existing details':'no details')+' and retires disclosure callbacks',async()=>{
 const provenance={engine:'original engine',source:{unknown:'exact source'}},selected={id:'original',name:'SIMULATED',start:0,end:6,provenance,...(hasDetails?{details:{existing:1}}:{})};let allowed=true;
 const state=initialState(),work={id:'original-work',state,initial:state,revision:0,events:[]},owner={},selectionIntent=createSelectionIntent();
 const useProps=props=>({...props,originalRecordsScope:useOriginalRecordsScope({owner,work,historyIndex:null,selected:props.selected,selectionIntent,readWork:()=>work,readHistory:()=>null,readSelected:()=>props.selected,isCurrent:()=>allowed})});
 await mountedChrome('WorkspaceInspector',{open:true,selected,tracks:[],isLive:false,decode:value=>value,assembly:'custom',chrom:'SIMULATED',annotationLibrary:[],sequenceLength:40,gcContent:'50',annotationCount:0,user:{id:'actor',name:'SIMULATED actor'},peers:[]},async({all,render})=>{
  let nodes=all;const label=hasDetails?'Original provenance':'Source feature details';
  const disclosure=nodes.find(node=>node.type==='details'&&chromeText(node).includes(label));assert.ok(disclosure,'original provenance must be reachable');
  await act(async()=>disclosure.props.onToggle({currentTarget:{open:true}}));nodes=await render({});
  const key=hasDetails?'Inspect source':'Inspect provenance';assert.ok(nodes.some(node=>node.type==='button'&&chromeText(node)===key));
  const held=nodes.find(node=>node.type==='button'&&chromeText(node)===key).props.onClick;allowed=false;await act(async()=>held());nodes=await render({});assert.equal(nodes.some(node=>node.type==='button'&&chromeText(node)==='Inspect unknown'),false);
  assert.equal(selected.provenance,provenance);assert.equal(provenance.source.unknown,'exact source');
 },{hostFactory:taggedHost,useProps});
});

