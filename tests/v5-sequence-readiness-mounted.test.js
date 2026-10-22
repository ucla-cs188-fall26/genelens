import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
const url=new URL('../src/SequenceTracks.jsx',import.meta.url),require=createRequire(import.meta.url);let source=await readFile(url,'utf8');
source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
const {code}=await transform(source,{loader:'jsx',format:'esm'}),Component=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
const nodes=node=>!node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(nodes)];
test('actual mounted conventional sequence distinguishes absent reference from genuine IUPAC letters',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas);let tree;
 // Execute the actual memoized component body under real React hooks; native
 // SVG output is captured, not interpreted as a Three object or painted DOM.
 function Capture(props){tree=Component.type(props);return null;}
 const state={genome:'hg38',chrom:'chr1',start:100,sequence:'ACGT',annotations:[],overlays:{}},view={center:2,span:4},selected=[],props={workspaceId:'work',userId:'actor',state,view,data:{genome:'hg38',chrom:'chr1',start:0,end:4,tracks:[]},peers:[],onSelect:record=>selected.push(record),onHover(){},onRange(){}};
 const render=async patch=>act(async()=>root.render(React.createElement(Capture,{...props,...patch})));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render({});const missing=nodes(tree).filter(node=>node.props?.['data-base']==='true');assert.equal(missing.filter(node=>node.props.children==='N').length,0,'missing payload must not render synthetic N');assert.equal(missing.filter(node=>typeof node.props.onClick==='function').length,0,'unknown letters must not expose exact base selection');
  await render({data:{...props.data,sequence:'NRYA'}});const ready=nodes(tree).filter(node=>node.props?.['data-base']==='true');assert.deepEqual(ready.map(node=>node.props.children),['N','R','Y','A']);ready[0].props.onClick({ctrlKey:false});assert.equal(selected[0].name,'N');assert.equal(selected[0].domain,'reference');assert.equal(selected[0].start,0);
  await render({data:{...props.data,chrom:'chr2',sequence:'CCCC'}});assert.equal(nodes(tree).filter(node=>node.props?.['data-base']==='true'&&node.props.children==='C').length,0,'wrong-locus tile cannot label this scene');
  assert.deepEqual(view,{center:2,span:4});assert.equal(state.sequence,'ACGT');
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
test('actual2D partial store slices keep gaps neutral and exact picks source-qualified; retired handlers cannot act',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas);let tree;
 const source={provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},store=createReferenceSequenceStore({actorId:'actor',sessionToken:{},request:async args=>({genome:'hg38',chrom:'chr1',start:args.start,end:args.end,sequence:args.start===0?'NR':'YA',source:'UCSC'})});
 for(const [start,end]of [[0,2],[4,6]]){const lease=store.acquire({source,chrom:'chr1',start,end,consumerId:'test',generation:{},purpose:'visible-sequence'});await lease.ready;lease.release();}
 const coverage=store.coverage({source,chrom:'chr1',start:0,end:6}),state={genome:'hg38',chrom:'chr1',start:100,sequence:'',annotations:[],overlays:{}},selected=[],props={workspaceId:'work',userId:'actor',state,view:{center:3,span:6},data:{genome:'hg38',chrom:'chr1',start:0,end:6,tracks:[],referenceCoverage:coverage},peers:[],onSelect:record=>selected.push(record),onHover(){},onRange(){}};
 function Capture(input){tree=Component.type(input);return null;}
 const render=async patch=>act(async()=>root.render(React.createElement(Capture,{...props,...patch})));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  const letters=nodes(tree).filter(node=>node.props?.['data-base']==='true');assert.deepEqual(letters.map(node=>node.props.children),['N','R','·','·','Y','A']);assert.equal(letters[2].props.onClick,undefined);letters[1].props.onClick({ctrlKey:false});assert.equal(selected[0].name,'R');assert.equal(selected[0].domain,'reference');assert.deepEqual(selected[0].anchor,{domain:'reference',kind:'interval',assembly:'hg38',contig:'chr1',start:1,end:2});
  const retained=letters[1].props.onClick;store.dispose();retained({ctrlKey:true});assert.equal(selected.length,1);await render({userId:'other'});assert.equal(nodes(tree).filter(node=>node.props?.['data-base']==='true'&&node.props.children!=='·').length,0);
 }finally{store.dispose();await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
