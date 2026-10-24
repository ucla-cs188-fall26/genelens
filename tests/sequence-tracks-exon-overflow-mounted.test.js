import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,forwardRef,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createProjectionTestScheduler} from './helpers/projection-scheduler.js';

// Complete actual SequenceTracks and its gated child hooks mount through a
// native SVG/DOM host adapter. This is not browser paint/hit-testing/AT proof.
const require=createRequire(import.meta.url);let serial=0;
const HostParent=React.createContext(null);
async function fixture(run){
 const projectionScheduler=createProjectionTestScheduler();
 const keys=['window','IS_REACT_ACT_ENVIRONMENT','__exonHost'],previous=Object.fromEntries(keys.map(key=>[key,globalThis[key]])),mounted=new Set();let root;
 const Native=forwardRef(function Native({tag,...props},ref){
  const stable=useRef(null);if(!stable.current){const attrs=new Map();stable.current=Object.assign(new EventTarget(),{tagName:tag.toUpperCase(),hidden:false,style:{},getAttribute:key=>attrs.get(key)??null,setAttribute:(key,value)=>attrs.set(key,String(value)),removeAttribute:key=>attrs.delete(key)});}
  const node=stable.current;node.props=props;
  node.parent=React.useContext(HostParent);
  useLayoutEffect(()=>{mounted.add(node);return()=>mounted.delete(node);},[]);
  useLayoutEffect(()=>{const cleanup=typeof ref==='function'?ref(node):undefined;if(ref&&typeof ref==='object')ref.current=node;return()=>{if(typeof cleanup==='function')cleanup();else if(typeof ref==='function')ref(null);else if(ref)ref.current=null;};},[ref]);
  return React.createElement(HostParent.Provider,{value:node},...React.Children.toArray(props.children).filter(React.isValidElement));
 });
 globalThis.__exonHost=(tag,props,...children)=>React.createElement(typeof tag==='string'?Native:tag,typeof tag==='string'?{...props,tag}:props,...children);
 globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{
  const url=new URL('../src/SequenceTracks.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
  source+='\nconst capture=globalThis.__exonHost;';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture',jsxFragment:'React.Fragment'});
  const Component=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#exon-overflow-'+(++serial))).default;
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const exons=Array.from({length:129},(_,index)=>({start:100+index*4,end:102+index*4}));
  const gene={id:'many-exons',name:'Many exon gene',genome:'hg38',chrom:'chrFixture',start:100,end:614,strand:'+',details:{exonStarts:exons.map(exon=>exon.start),exonEnds:exons.map(exon=>exon.end)}};
  const track={id:'gene-source',label:'Declared source',kind:'genes',features:[gene]},state={genome:'hg38',chrom:'chrFixture',start:0,sequence:'A'.repeat(800),annotations:[],overlays:{}},data={genome:state.genome,chrom:state.chrom,start:0,sequence:state.sequence,tracks:[track]},selected=[];
  let props={projectionScheduler,workspaceId:'working',userId:'actor',state,data,view:{center:400,span:800},peers:[],onSelect:(record,options)=>selected.push({record,options}),onHover(){},onRange(){}};
  const original=structuredClone({state,data});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Component,props)));await projectionScheduler.drain();};
  const nodes=()=>[...mounted];
  const text=value=>Array.isArray(value)?value.map(text).join(''):typeof value==='string'||typeof value==='number'?String(value):React.isValidElement(value)?text(value.props.children):'';
  const readable=()=>nodes().filter(node=>['TEXT','TITLE','SPAN','P','SMALL','BUTTON','SUMMARY'].includes(node.tagName)).map(node=>text(node.props.children)).join('\n');
  await render({});await run({render,nodes,readable,selected,gene,track,exons,state,data,get props(){return props;}});
  assert.deepEqual({state,data},original,'Presentation must not change scientific annotations or DNA');
 }finally{try{if(root)await act(async()=>root.unmount());}finally{for(const[key,value]of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}}
}

test('one exact gene with129 in-view exons preserves128 SVG budget and discloses one omitted exon',()=>fixture(async f=>{
 assert.equal(f.nodes().filter(node=>node.props.className==='track-feature').length,1,'Fixture must not enter outer300-feature overflow');
 assert.equal(f.nodes().filter(node=>node.props['data-exon']==='true').length,128);
 assert.match(f.readable(),/129 in[- ]view exons[^\n]*128 (?:displayed|shown)[^\n]*1 (?:omitted|additional|not shown)/i,'Viewport exon omission needs explicit counts, not apparent absence');
}));

test('original whole-gene inspection remains keyboard reachable with all129 source exon intervals',()=>fixture(async f=>{
 const hit=f.nodes().find(node=>node.props['data-gene-hit-target']==='true');assert.ok(hit);assert.equal(hit.props.role,'button');assert.equal(hit.props.tabIndex,'0');
 let prevented=false;hit.props.onKeyDown({key:'Enter',preventDefault(){prevented=true;}});assert.equal(prevented,true);assert.equal(f.selected.length,1);
 assert.equal(f.selected[0].record.id,f.gene.id);assert.equal(f.selected[0].record.track,f.track.id);assert.deepEqual(f.selected[0].record.details,f.gene.details);assert.equal(f.selected[0].record.details.exonStarts.length,129);assert.deepEqual(f.selected[0].options,{zoom:false});
}));

test('128 in-view and excluded129th exon do not report a false viewport omission',()=>fixture(async f=>{
 const gene={...f.gene,details:{...f.gene.details,exonStarts:f.gene.details.exonStarts.slice(0,128),exonEnds:f.gene.details.exonEnds.slice(0,128)}};
 await f.render({data:{...f.data,tracks:[{...f.track,features:[gene]}]}});assert.equal(f.nodes().filter(node=>node.props['data-exon']==='true').length,128);assert.doesNotMatch(f.readable(),/\b(?:omitted|additional|not shown)\b.*exon|exon.*\b(?:omitted|additional|not shown)\b/i);
 // The original129th exon [612,614) begins at the new viewport's exclusive end.
 await f.render({data:f.data,view:{center:306,span:612}});assert.equal(f.nodes().filter(node=>node.props['data-exon']==='true').length,128);assert.doesNotMatch(f.readable(),/\b(?:omitted|additional|not shown)\b.*exon|exon.*\b(?:omitted|additional|not shown)\b/i);
}));

test('two dense genes use separate HTML rows below SVG and each original inspection dispatches once',()=>fixture(async f=>{
 const other={...f.gene,id:'second-gene',name:'Second dense gene'};
 await f.render({data:{...f.data,tracks:[{...f.track,features:[f.gene,other]}]}});
 assert.equal(f.nodes().filter(node=>node.props['data-exon']==='true').length,256);
 const disclosure=f.nodes().find(node=>node.tagName==='DETAILS'&&node.props.className==='exon-omission-details');assert.ok(disclosure);assert.equal(disclosure.props.open,true);
 const summary=f.nodes().find(node=>node.tagName==='SUMMARY'&&node.parent===disclosure);assert.ok(summary);assert.match(f.readable(),/2 omitted in-view exon boxes across 2 gene\/transcript records/);
 const list=f.nodes().find(node=>node.tagName==='UL'&&node.parent===disclosure);assert.ok(list);assert.equal(list.props.style.maxHeight,220);assert.equal(list.props.style.overflowY,'auto');
 const buttons=f.nodes().filter(node=>node.tagName==='BUTTON'&&node.parent?.parent===list);assert.equal(buttons.length,2);
 assert.equal(f.nodes().filter(node=>node.tagName==='TEXT').some(node=>/omitted/.test(String(node.props.children))),false,'No count is painted over SVG gene labels');
 function dispatch(node,type,extra={}){let stopped=false,prevented=false;const event={...extra,stopPropagation(){stopped=true;},preventDefault(){prevented=true;}};for(let current=node;current;current=current.parent){event.currentTarget=current;current.props[type]?.(event);if(stopped)break;}return {stopped,prevented};}
 for(const [index,button]of buttons.entries()){
  for(let parent=button.parent;parent;parent=parent.parent)assert.notEqual(parent.tagName,'SVG','Inspection controls must be outside the SVG bubbling path');
  const before=f.selected.length;const click=dispatch(button,'onClick');assert.equal(click.stopped,true);assert.equal(f.selected.length,before+1);assert.equal(f.selected.at(-1).record.id,index===0?f.gene.id:other.id);assert.deepEqual(f.selected.at(-1).record.details,f.gene.details);assert.deepEqual(f.selected.at(-1).options,{zoom:false});
  const key=dispatch(button,'onKeyDown',{key:'Enter'});assert.equal(key.stopped,true);assert.equal(key.prevented,false,'Native button default activation must remain available');
  // Controlled native-button default action: keydown itself never also selects.
  assert.equal(f.selected.length,before+1);dispatch(button,'onClick');assert.equal(f.selected.length,before+2);
 }
}));

test('same-name isoforms retain visible transcript/source identity and exact original inspection',()=>fixture(async f=>{
 const first={...f.gene,id:'isoform-a',name:'Shared gene',details:{...f.gene.details,name:'TX-A'},provenance:{source:'Declared annotation',track:f.track.id,sourceVersion:'release-A'}},second={...f.gene,id:'isoform-b',name:'Shared gene',details:{...f.gene.details,name:'TX-B'},provenance:{source:'Declared annotation',track:f.track.id,sourceVersion:'release-B'}};
 await f.render({data:{...f.data,tracks:[{...f.track,source:'Declared annotation',sourceVersion:'catalog-v1',features:[first,second]}]}});
 const list=f.nodes().find(node=>node.tagName==='UL'&&node.parent?.props.className==='exon-omission-details');assert.ok(list);
 const buttons=f.nodes().filter(node=>node.tagName==='BUTTON'&&node.parent?.parent===list);assert.equal(buttons.length,2);
 assert.match(f.readable(),/Shared gene · TX-A · gene-source · release-A/);assert.match(f.readable(),/Shared gene · TX-B · gene-source · release-B/);assert.match(f.readable(),/Source track gene-source · Declared annotation · version catalog-v1/);assert.match(f.readable(),/101–614 \((?:source|display) interval\)/);
 for(const [index,button]of buttons.entries()){let stopped=false;const before=f.selected.length;button.props.onClick({stopPropagation(){stopped=true;},ctrlKey:false});assert.equal(stopped,true);assert.equal(f.selected.length,before+1);assert.equal(f.selected.at(-1).record.id,index===0?first.id:second.id);assert.equal(f.selected.at(-1).record.details.name,index===0?'TX-A':'TX-B');assert.equal(f.selected.at(-1).record.provenance.sourceVersion,index===0?'release-A':'release-B');assert.deepEqual(f.selected.at(-1).options,{zoom:false});}
}));

test('hidden gene overlay does not parse its exon metadata for the disclosure',()=>fixture(async f=>{
 let reads=0;const details={...f.gene.details};Object.defineProperty(details,'exonStarts',{enumerable:true,get(){reads++;return f.gene.details.exonStarts;}});
 const hidden={...f.track,id:'hidden-genes',features:[{...f.gene,id:'hidden-gene',details}]};
 await f.render({state:{...f.state,overlays:{'hidden-genes':false}},data:{...f.data,tracks:[hidden]}});assert.equal(reads,0);assert.equal(f.nodes().filter(node=>node.props.className==='exon-omission-details').length,0);
 await f.render({state:{...f.state,overlays:{'hidden-genes':true}}});assert.ok(reads>0);assert.equal(f.nodes().filter(node=>node.props['data-exon']==='true').length,128);
}));
