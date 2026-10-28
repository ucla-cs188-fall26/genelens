import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {NavigationPreferencesContext,useNavigationPreferences} from '../src/navigation-preferences.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const storage={getItem:()=>null,setItem(){}};
const preferenceWrapper={useProps:props=>({...props,navigation:useNavigationPreferences('snapshot-actor',{storage})}),wrap:(Component,{navigation,...props})=>React.createElement(NavigationPreferencesContext.Provider,{value:navigation},React.createElement(Component,props))};
import {createRunSnapshotInspection} from '../shared/run-snapshot-inspection.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const nodes=tree=>tree&&typeof tree==='object'?[tree,...[tree.props?.children].flat(Infinity).flatMap(nodes)]:[];
async function fixture(run){const actor=createVerifiedToolActor('snapshot-actor');
 const previous=globalThis.document;globalThis.document={activeElement:null,addEventListener(){},removeEventListener(){}};
 const manifest={id:'original-run',workspaceId:'A',scope:'sequence',status:'completed',module:'motif',inputs:{sequence:'AACCGGCC',pattern:'CC'},source:{assembly:'custom',contig:'original-A',start0:100,end0:108,sequence:'AACCGGCC',revision:'original-revision',coordinateDomain:'project'}},target={runId:manifest.id,assembly:'custom',contig:'original-A',coordinateDomain:'project',revision:'original-revision',start0:102,end0:104},result={pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'},{start:6,end:8,strand:'+',sequence:'CC'}]},inspection=createRunSnapshotInspection({manifest,result},target,'A');assert.equal(inspection.status,'available');

 const before=structuredClone(inspection),currentDocument={id:'B',state:{genome:'hg38',chrom:'chr2',sequence:'TTTT',view:{center:999,span:200}}},currentBefore=structuredClone(currentDocument);
 try{return await mountedChrome('RunSnapshotInspection',{inspection,onClose(){}},async({env})=>{
 const tree=()=>env.output,scene=()=>nodes(tree()).find(node=>node.props?.workspaceId==='snapshot:A:original-run'&&node.props?.onSelect),button=label=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)===label),records=()=>env.nativeNodes().filter(node=>node.tag==='button'&&node.props.title==='Inspect original record; Ctrl-click to frame');
 const disclosure=env.nativeNodes().find(node=>node.tag==='details'&&chromeText(node).startsWith('Original result records'));await act(async()=>disclosure.props.onToggle({currentTarget:{open:true}}));
 await run({inspection,tree,scene,button,records,native:()=>env.nativeNodes()});assert.deepEqual(inspection,before);assert.deepEqual(currentDocument,currentBefore);
 },{...preferenceWrapper,sourceTransform:(source,url)=>url.pathname.endsWith('/RunSnapshotInspection.jsx')?source.replace("import SequenceTracks from './SequenceTracks.jsx';",'const SequenceTracks=()=>null;').replace("const GenomeScene=lazy(()=>import('./GenomeScene.jsx'));",'const GenomeScene=()=>null;'):source});
 }finally{actor.retire();if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
}

test('actual mounted original-record ordinary click inspects only while Ctrl frames snapshot coordinates',()=>fixture(async f=>{
 const initialView=f.scene().props.view,records=f.records();assert.equal(records.length,2);
 await act(async()=>records[1].props.onClick({ctrlKey:false}));assert.equal(f.scene().props.view,initialView);assert.equal(f.scene().props.selectedFeature.start,106);assert.deepEqual(f.scene().props.selectedRange,{start:6,end:8});
 await act(async()=>records[1].props.onClick({ctrlKey:true}));assert.equal(f.scene().props.view.center,107);assert.equal(f.scene().props.view.span,36);assert.equal(f.scene().props.view.camera,null);assert.equal(f.scene().props.state.chrom,'original-A');
}));
test('explicit original snapshot frame zoom and reset controls retain their navigation behavior',()=>fixture(async f=>{
 const records=f.records();await act(async()=>records[1].props.onClick({ctrlKey:true}));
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
test('actual snapshot strand change retires held old scene commands without losing ordinary current inspection',()=>fixture(async f=>{
 const old=f.scene().props;await act(async()=>f.button('Snapshot strand +').props.onClick());assert.equal(f.scene().props.strand,'-');const view=f.scene().props.view,feature=f.inspection.data.tracks[0].features[1];
 await act(async()=>{old.onSelect(feature,{zoom:true});old.onRequestExact(106.5);old.onCameraChange({position:[9,9,9]});});assert.equal(f.scene().props.view,view);
 await act(async()=>f.scene().props.onSelect(feature,{zoom:true}));assert.equal(f.scene().props.view.center,107);assert.equal(f.scene().props.state.sequence,f.inspection.state.sequence);
}));
test('actual snapshot full-record orthogonal pan preserves the original explicitly framed edge center',()=>fixture(async f=>{const before=f.scene().props.view,camera={position:[0,2,30],target:[0,2,0]};await act(async()=>f.scene().props.onPinchView({...before,camera}));assert.equal(f.scene().props.view.center,before.center);assert.equal(f.scene().props.view.span,before.span);assert.deepEqual(f.scene().props.view.camera,camera);}));


test('snapshot leads with human original bases and retains exact native coordinates in a separate disclosure',()=>fixture(async f=>{
 const paragraphs=f.native().filter(node=>node.tag==='p').map(chromeText);
 assert.ok(paragraphs.some(text=>text.includes('original project bases 103\u2013104')));
 const native=f.native().find(node=>node.tag==='details'&&chromeText(node).startsWith('Native snapshot coordinates'));
 assert.ok(native);assert.notEqual(native.props.open,true);assert.match(chromeText(native),/original project coordinates 102\u2013104 \(zero-based, half-open\)/);
 assert.deepEqual([f.inspection.target.start0,f.inspection.target.end0],[102,104]);
}));
