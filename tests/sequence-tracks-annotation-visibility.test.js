import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {createProjectionTestScheduler} from './helpers/projection-scheduler.js';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {exportAnnotationBed} from '../shared/annotation-export.js';

const require=createRequire(import.meta.url),url=new URL('../src/SequenceTracks.jsx',import.meta.url);
let source=await readFile(url,'utf8');
source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
const {code}=await transform(source,{loader:'jsx',format:'esm'});
const {default:SequenceTracks}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const note=(id,extra={})=>({id,label:`annotation-${id}`,kind:'highlight',start:10,end:20,color:'#66dfb1',...extra});
const stateFor=()=>applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr11',start:100,sequence:'ACGT'.repeat(24),source:'UCSC'}});
async function render(state){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const projectionScheduler=createProjectionTestScheduler(),props={projectionScheduler,state,view:{center:148,span:96},data:{tracks:[{id:'provider',kind:'genes',label:'Provider evidence',features:[{id:'provider-feature',start:105,end:120,name:'provider-record'}]}]},peers:[],onSelect(){},onRange(){},onHover(){}};
 let captured;function Mounted(){captured=SequenceTracks.type(props);return null;}
 const canvas={width:20,height:20},root=createRoot(canvas);
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Mounted)));await projectionScheduler.drain();return renderToStaticMarkup(captured);}
 finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}

test('actual 2D annotation markup hides resolved/hidden notes but retains open and legacy notes',async()=>{
 const state=stateFor();state.annotations=[note('open',{status:'open'}),note('legacy'),note('resolved',{status:'resolved'}),note('hidden',{hidden:true}),note('hidden-resolved',{hidden:true,status:'resolved'})];
 const before=JSON.stringify(state),html=await render(state);
 for(const id of ['open','legacy'])assert.ok(html.includes(`annotation-${id}`));
 for(const id of ['resolved','hidden','hidden-resolved'])assert.ok(!html.includes(`annotation-${id}`));
 assert.match(html,/Provider evidence/);assert.match(html,/provider-record/);
 assert.equal(JSON.stringify(state),before,'presentation cannot mutate annotations or evidence');
});

test('reference annotations follow the same visibility policy and retain contig isolation',async()=>{
 const state=stateFor(),anchor={domain:'reference',kind:'interval',assembly:'hg38',contig:'chr11',start:110,end:120};
 state.annotations=[note('reference-open',{anchor}),note('reference-resolved',{anchor,status:'resolved'}),note('other-contig',{anchor:{...anchor,contig:'chr2'}})];
 let html=await render(state);assert.match(html,/annotation-reference-open/);assert.doesNotMatch(html,/annotation-reference-resolved|annotation-other-contig/);
 state.annotations[1]={...state.annotations[1],status:'open'};
 html=await render(state);assert.match(html,/annotation-reference-resolved/);
 state.annotations[1]={...state.annotations[1],hidden:true};
 assert.doesNotMatch(await render(state),/annotation-reference-resolved/);
});

test('resolved and hidden presentation policy does not exclude saved intervals from BED export',()=>{
 const state=stateFor();state.annotations=[note('resolved',{status:'resolved'}),note('hidden',{hidden:true})];
 const before=JSON.stringify(state),bed=exportAnnotationBed(state,'visibility');
 assert.match(bed,/annotation-resolved/);assert.match(bed,/annotation-hidden/);
 assert.equal(JSON.stringify(state),before);
});
