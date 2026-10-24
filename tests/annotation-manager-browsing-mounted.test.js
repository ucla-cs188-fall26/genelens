import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {annotationIntervalBounds,annotationIntervalUpdate} from '../shared/annotation-interval-edit.js';
import {createAnchor} from '../shared/coordinate-model.js';
const require=createRequire(import.meta.url),source=await readFile(new URL('../src/AnnotationManager.jsx',import.meta.url),'utf8');
const body=source.slice(source.indexOf('export function AnnotationManager(')).replace('return <section className="annotation-manager"','capture(<section className="annotation-manager"').replace(/<\/section>;\r?\n}/,'</section>);return null;\n}');
const {code}=await transform(`import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};import {restoredAnnotationTarget} from ${JSON.stringify(new URL('../shared/annotation-restoration.js',import.meta.url).href)};let capture;export function setup(fn){capture=fn;}const annotationCoordinates=()=>'';const AnnotationIntervalFields='interval-editor';const AnchoredNoteEditor='note-editor';${body}`,{loader:'jsx',format:'esm'}),production=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const nodes=node=>!node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(nodes)];
async function fixture(run){
 const present=Object.hasOwn(globalThis,'IS_REACT_ACT_ENVIRONMENT'),prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas);let tree;production.setup(value=>{tree=value;});const calls=[],returns=[],context={workspaceId:'w',userId:'u',generation:1,historyIndex:null,sourceKey:'A',session:{},canAnnotate:true};
 let props={workspaceId:'w',userId:'u',state:{genome:'custom',chrom:'A',start:1000,sequence:'ACGTACGT',view:{strand:'-'},annotations:[{id:'a',kind:'text',label:'Original A',start:1,end:3}],deletedAnnotations:[{id:'deleted',kind:'text',label:'Deleted original',start:2,end:4},{id:'lost',kind:'text',label:'Lost target',mappingStatus:'deleted-target',start:2,end:4}]},range:{start:1,end:3},browsingReference:true,selectionAvailable:false,canEditNote:()=>false,onAction:(...args)=>{calls.push(args);return Promise.resolve();},onFocus(){},onEditNote:()=>{throw Error('B cannot hand off A scene text editor');},onReturnWorking:()=>returns.push('return'),readContext:expected=>({...context,currentIntent:!expected||expected.session===context.session})};
 props.state.deletedAnnotations[0].anchor=createAnchor(props.state,{start:2,end:4});
 const find=label=>nodes(tree).find(node=>node.type==='button'&&node.props.children===label);
 // Child types are symbolic here; clean reader stubs only permit deliberate
 // fixture row navigation. Actual dirty/pending guards have composed coverage.
 const open=async id=>{for(const child of nodes(tree).filter(n=>['note-editor','interval-editor'].includes(n.type)))child.props.registerDraftGuard(()=>({status:'clean'}));const row=nodes(tree).find(n=>n.type==='article'&&n.key===id);const button=nodes(row).find(n=>n.type==='button'&&n.props.children==='Edit details');await act(async()=>button?.props.onClick());};
 const update=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(production.AnnotationManager,props)));if(!nodes(tree).some(n=>n.type==='note-editor'))await open(nodes(tree).find(n=>n.type==='article')?.key);};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await update({});await run({calls,returns,find,update,open,get props(){return props;},get nodes(){return nodes(tree);}});}finally{try{await act(async()=>root.unmount());}finally{if(present)globalThis.IS_REACT_ACT_ENVIRONMENT=prior;else delete globalThis.IS_REACT_ACT_ENVIRONMENT;}}
}

test('mounted manager offers explicit selection restoration for unresolved project history without mutating stored target or reference identity',()=>fixture(async f=>{
 await act(async()=>f.nodes.find(node=>node.props?.type==='checkbox').props.onChange({target:{checked:true}}));
 const base=f.props.state;
 for(const foreign of [false,true]){
  const note={id:'historical',kind:'text',label:'Historical input',start:100,end:110,status:'deleted',...(foreign?{anchor:{...createAnchor(base,{start:1,end:3}),assembly:'old-assembly',start:100,end:110}}:{})},snapshot=structuredClone(note);
  await f.update({state:{...base,annotations:[],deletedAnnotations:[note]},selectionAvailable:false});const disabled=f.find('Restore at current selection');assert.ok(disabled);assert.equal(disabled.props.disabled,true);await act(async()=>disabled.props.onClick());assert.deepEqual(f.calls,[]);assert.deepEqual(note,snapshot);
  await f.update({selectionAvailable:true,browsingReference:false,range:{start:1,end:3}});await act(async()=>f.find('Restore at current selection').props.onClick());assert.deepEqual(f.calls.at(-1),['restoreAnnotation',{id:'historical',anchor:{kind:'interval',start:1,end:3,boundary:1,strand:'-'}}]);assert.deepEqual(note,snapshot);f.calls.length=0;
 }
 const reference={id:'reference',kind:'highlight',status:'deleted',start:100,end:110,anchor:{kind:'interval',domain:'reference',assembly:'hg38',contig:'chr2',start:100,end:110,strand:'-'}};
 await f.update({state:{...base,annotations:[],deletedAnnotations:[reference]}});assert.equal(f.find('Restore at current selection'),undefined);await act(async()=>f.find('Restore').props.onClick());assert.deepEqual(f.calls,[['restoreAnnotation',{id:'reference'}]]);
 await f.update({readOnly:true});assert.equal(f.find('Restore').props.disabled,true);
}));
test('mounted canonical manager keeps A notes/deleted entries and endpoint writes while disabling only B selection/overlay controls',()=>fixture(async f=>{
 await act(async()=>f.nodes.find(node=>node.props?.type==='checkbox').props.onChange({target:{checked:true}}));assert.equal(f.nodes.filter(node=>node.type==='article').length,3);assert.equal(f.find('Delete').props.disabled,false);assert.equal(f.find('Reanchor to current selection').props.disabled,true);assert.equal(f.find('Edit annotation text').props.disabled,true);
 const interval=f.nodes.find(node=>node.type==='interval-editor');assert.equal(interval.props.state.chrom,'A');assert.equal(interval.props.state.start,1000);assert.equal(interval.props.readOnly,false);await interval.props.onSave({id:'a',anchor:{kind:'interval',start:2,end:5,strand:'-'}});assert.deepEqual(f.calls.at(-1),['updateAnnotation',{id:'a',anchor:{kind:'interval',start:2,end:5,strand:'-'}}]);
 await act(async()=>f.find('Reanchor to current selection').props.onClick());await f.open('lost');assert.equal(f.find('Restore at current selection').props.disabled,true);await act(async()=>f.find('Restore at current selection').props.onClick());assert.equal(f.calls.length,1);await f.open('deleted');assert.equal(f.find('Restore').props.disabled,false);await act(async()=>f.find('Restore').props.onClick());assert.deepEqual(f.calls.at(-1),['restoreAnnotation',{id:'deleted'}]);await act(async()=>f.find('Return to opened DNA').props.onClick());assert.deepEqual(f.returns,['return']);
}));
test('mounted reanchor range token rejects retained old range but current exact zero boundary remains valid',()=>fixture(async f=>{
 await f.update({selectionAvailable:true,browsingReference:false,range:{start:1,end:3}});const stale=f.find('Reanchor to current selection').props.onClick;await f.update({range:{start:0,end:0}});await act(async()=>stale());assert.deepEqual(f.calls,[]);await act(async()=>f.find('Reanchor to current selection').props.onClick());assert.deepEqual(f.calls,[['updateAnnotation',{id:'a',anchor:{kind:'boundary',start:0,end:0,boundary:0,strand:'-'}}]]);
}));
test('mounted mixed-domain fields use A project bounds and actual B reference bounds without crossassembly guessing',()=>fixture(async f=>{
 const reference={id:'ref-B',kind:'highlight',label:'B reference',start:10,end:20,anchor:{domain:'reference',assembly:'hg19',contig:'chr1',kind:'interval',start:10,end:20}},referenceState={genome:'hg19',chrom:'chr1',start:900000,sequence:'',reference:''},referenceChromosomes=[{name:'chr1',size:1000000}];
 const state={genome:'custom',chrom:'A',start:1000,sequence:'ACGTACGT',view:{strand:'-'},annotations:[{id:'a',kind:'text',label:'A original',start:1,end:3},reference],deletedAnnotations:[]};await f.update({state,referenceState,referenceChromosomes,chromosomes:[{name:'A',size:8}]});
 await f.open('a');const project=f.nodes.find(node=>node.type==='interval-editor').props;await f.open('ref-B');const remote=f.nodes.find(node=>node.type==='interval-editor').props;
 assert.equal(project.state,state);assert.deepEqual(annotationIntervalBounds(project.annotation,project.state,project.chromosomes),{min:0,max:8,domain:'project'});assert.equal(remote.state,referenceState);assert.equal(remote.chromosomes,referenceChromosomes);assert.deepEqual(annotationIntervalBounds(remote.annotation,remote.state,remote.chromosomes),{min:0,max:1000000,domain:'reference'});
 const payload=annotationIntervalUpdate(remote.annotation,remote.state,remote.chromosomes,11,25);await remote.onSave(payload);assert.deepEqual(f.calls,[['updateAnnotation',{id:'ref-B',anchor:{...reference.anchor,kind:'interval',start:11,end:25}}]]);
 assert.throws(()=>annotationIntervalBounds({...reference,anchor:{...reference.anchor,assembly:'hg38'}},remote.state,remote.chromosomes),/Switch to this annotation assembly/);assert.throws(()=>annotationIntervalBounds(reference,referenceState,[]),/Chromosome bounds are unavailable/);
}));
