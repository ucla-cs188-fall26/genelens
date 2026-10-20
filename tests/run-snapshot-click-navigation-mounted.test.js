import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createRunSnapshotInspection} from '../shared/run-snapshot-inspection.js';
const require=createRequire(import.meta.url);
let source=await readFile(new URL('../src/RunSnapshotInspection.jsx',import.meta.url),'utf8');
source=source.replace("from 'react'",'from '+JSON.stringify(pathToFileURL(require.resolve('react')).href)).replace("import SequenceTracks from './SequenceTracks.jsx';",'const SequenceTracks="snapshot-tracks";');
source+='\nfunction capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};} export function Mounted(props){globalThis.__snapshotClickTree=RunSnapshotInspection(props);return null;}';
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const nodes=tree=>tree&&typeof tree==='object'?[tree,...(tree.children||[]).flatMap(nodes)]:[];
async function fixture(run){
 const previous={document:globalThis.document,IS_REACT_ACT_ENVIRONMENT:globalThis.IS_REACT_ACT_ENVIRONMENT,__snapshotClickTree:globalThis.__snapshotClickTree};
 globalThis.document={activeElement:null,addEventListener(){},removeEventListener(){}};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const manifest={id:'original-run',workspaceId:'A',scope:'sequence',status:'completed',module:'motif',inputs:{sequence:'AACCGGCC',pattern:'CC'},source:{assembly:'custom',contig:'original-A',start0:100,end0:108,sequence:'AACCGGCC',revision:'original-revision',coordinateDomain:'project'}},target={runId:manifest.id,assembly:'custom',contig:'original-A',coordinateDomain:'project',revision:'original-revision',start0:102,end0:104},result={pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'},{start:6,end:8,strand:'+',sequence:'CC'}]},inspection=createRunSnapshotInspection({manifest,result},target,'A');assert.equal(inspection.status,'available');
 const before=structuredClone(inspection),currentDocument={id:'B',state:{genome:'hg38',chrom:'chr2',sequence:'TTTT',view:{center:999,span:200}}},currentBefore=structuredClone(currentDocument),canvas={width:20,height:20},root=createRoot(canvas);
 const tree=()=>globalThis.__snapshotClickTree,scene=()=>nodes(tree()).find(node=>node.props?.workspaceId==='snapshot:A:original-run'&&node.props?.onSelect),button=label=>nodes(tree()).find(node=>node.type==='button'&&node.children.includes(label));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Mounted,{inspection,onClose(){}})));await run({inspection,tree,scene,button});assert.deepEqual(inspection,before);assert.deepEqual(currentDocument,currentBefore);
 }finally{await act(async()=>root.unmount());for(const [key,value]of Object.entries(previous))if(value===undefined)delete globalThis[key];else globalThis[key]=value;}
}
test('actual mounted original-record ordinary click inspects only while Ctrl frames snapshot coordinates',()=>fixture(async f=>{
 const initialView=f.scene().props.view,records=nodes(f.tree()).filter(node=>node.type==='button'&&node.props.title==='Inspect original record; Ctrl-click to frame');assert.equal(records.length,2);
 await act(async()=>records[1].props.onClick({ctrlKey:false}));assert.equal(f.scene().props.view,initialView);assert.equal(f.scene().props.selectedFeature.start,106);assert.deepEqual(f.scene().props.selectedRange,{start:6,end:8});
 await act(async()=>records[1].props.onClick({ctrlKey:true}));assert.equal(f.scene().props.view.center,107);assert.equal(f.scene().props.view.span,36);assert.equal(f.scene().props.view.camera,null);assert.equal(f.scene().props.state.chrom,'original-A');
}));
test('explicit original snapshot frame zoom and reset controls retain their navigation behavior',()=>fixture(async f=>{
 const records=nodes(f.tree()).filter(node=>node.type==='button'&&node.props.title==='Inspect original record; Ctrl-click to frame');await act(async()=>records[1].props.onClick({ctrlKey:true}));
 await act(async()=>f.button('Frame original result').props.onClick());assert.deepEqual(f.scene().props.view,f.inspection.view);assert.deepEqual(f.scene().props.selectedRange,f.inspection.selectedRange);
 await act(async()=>f.button('Zoom in snapshot').props.onClick());assert.ok(Math.abs(f.scene().props.view.span-25.2)<1e-10);await act(async()=>f.button('Zoom out snapshot').props.onClick());assert.ok(Math.abs(f.scene().props.view.span-35.28)<1e-10);
 await act(async()=>f.scene().props.onCameraChange({position:[1,2,3]}));assert.ok(f.scene().props.view.camera);await act(async()=>f.button('Reset snapshot view').props.onClick());assert.equal(f.scene().props.view.camera,null);
}));
test('snapshot shared surface Ctrl options frame original DNA without changing ordinary inspection behavior',()=>fixture(async f=>{
 const original=f.scene().props.view,feature=f.inspection.data.tracks[0].features[1];await act(async()=>f.scene().props.onSelect(feature,{zoom:false}));assert.equal(f.scene().props.view,original);assert.equal(f.scene().props.selectedFeature,feature);
 await act(async()=>f.scene().props.onSelect(feature,{zoom:true}));assert.equal(f.scene().props.view.center,107);assert.equal(f.scene().props.view.span,36);assert.equal(f.scene().props.state.sequence,'AACCGGCC');
}));
test('snapshot exact-base Ctrl callback accepts only finite coordinates inside the original snapshot',()=>fixture(async f=>{
 const original=f.scene().props.view;assert.equal(typeof f.scene().props.onRequestExact,'function');
 for(const coordinate of [NaN,Infinity,-Infinity,99,108,999999]){await act(async()=>f.scene().props.onRequestExact(coordinate));assert.equal(f.scene().props.view,original);}
 await act(async()=>f.scene().props.onRequestExact(106.5));assert.equal(f.scene().props.view.center,106.5);assert.equal(f.scene().props.view.span,36);assert.equal(f.scene().props.view.sceneLevel,'sequence');assert.equal(f.scene().props.view.camera,null);assert.equal(f.scene().props.state.chrom,'original-A');
}));
