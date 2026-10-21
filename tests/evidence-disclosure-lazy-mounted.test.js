import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {transform} from 'esbuild';

// Mount the ACTUAL component and every React child (including future lazy
// children/hooks). Only native DOM hosts are replaced for this no-browser root.
// No component-return capture which could skip evaluating inspector children.
const require=createRequire(import.meta.url),hosts=new Set();
const serializationOwners=new WeakMap(),jsonMarker='__evidenceDisclosureJSON';
// Delegates native JSON unchanged, but observes only calls made by the actual
// compiled EvidenceStatus module. Renderer diagnostics can stringify props too;
// they must not be mistaken for source inspector work.
globalThis[jsonMarker]={stringify(value,...args){
 const metadata=value&&typeof value==='object'&&!Array.isArray(value)?serializationOwners.get(value.vcfDataset):null;
 const records=Array.isArray(value)?serializationOwners.get(value[0]?.original):null;
 if(metadata)metadata.counts.metadata++;
 if(records)records.counts.records++;
 return JSON.stringify(value,...args);
}};
function Host({tag,...props}){
 const ref=useRef(null);if(!ref.current)ref.current={tag,open:!!props.open};
 const node=ref.current;node.props=props;if(props.open!==undefined)node.open=!!props.open;
 useLayoutEffect(()=>{hosts.add(node);return()=>hosts.delete(node);},[]);
 return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
}
function create(type,props,...children){return React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children);}
const marker='__evidenceDisclosureHost';
globalThis[marker]=create;
// Root may select a retained ORIGINAL source for the counter baseline control.
// This affects only source reading/relative import resolution, not expectations.
const url=process.env.BIOLENS_DISCLOSURE_SOURCE_FILE?pathToFileURL(resolve(process.env.BIOLENS_DISCLOSURE_SOURCE_FILE)):new URL('../src/EvidenceStatus.jsx',import.meta.url);
let source=await readFile(url,'utf8');
source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
source+=`\nconst create=globalThis.${marker};const JSON=globalThis.${jsonMarker};`;
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'create'});
const {default:EvidenceStatus}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
delete globalThis[marker];
delete globalThis[jsonMarker];
const text=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text(value.props.children):'';
const summary=node=>React.Children.toArray(node.props.children).filter(React.isValidElement).find(child=>child.type===Host&&child.props.tag==='summary');
const detail=label=>{const found=[...hosts].filter(node=>node.tag==='details'&&text(summary(node))===label);assert.equal(found.length,1,`One real disclosure ${label}`);return found[0];};
async function toggle(label,open){const node=detail(label);node.open=open;await act(async()=>{node.props.onToggle?.({target:node,currentTarget:node,type:'toggle'});});}
const preTexts=()=>[...hosts].filter(node=>node.tag==='pre').map(node=>text(node.props.children));
function fixture(id='A'){
 const counts={metadata:0,records:0};
 const chunks=['inert bounded source '+id];
 const original={literal:'original variant '+id};
 const dataset={sourceSha256:id.repeat(64),sourceChunks:chunks};
 serializationOwners.set(dataset,{counts,id});serializationOwners.set(original,{counts,id});
 return {counts,track:{id:'same-source',label:'Source '+id,source:'User VCF import',type:'vcf',kind:'custom',status:'failed',error:'Controlled failure '+id,vcfDataset:dataset,features:[{id:'record-'+id,anchor:{assembly:'hg38',contig:'chr1',start0:4,end0:5},details:original}]}};
}
async function mounted(body){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:10,height:10},root=createRoot(canvas);let props,key='workspace-A:live';
 const render=async(next,nextKey=key)=>{props=next;key=nextKey;await act(async()=>root.render(React.createElement(EvidenceStatus,{...props,key})));};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await body({render});}
 finally{await act(async()=>root.unmount());assert.equal(hosts.size,0);if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('closed outer/source/inspector disclosures do not serialize heavy source or records; status and retry remain immediate',()=>mounted(async({render})=>{
 const {track,counts}=fixture(),retried=[];await render({tracks:[track],onRetry:id=>retried.push(id)});
 assert.deepEqual(counts,{metadata:0,records:0},'Native closed details must not execute JSON builders');
 assert.ok([...hosts].some(node=>node.tag==='summary'&&text(node.props.children)==='Source A · failed'));
 assert.ok([...hosts].some(node=>node.props.role==='status'&&text(node.props.children)==='Controlled failure A'));
 const retry=[...hosts].find(node=>node.tag==='button'&&text(node.props.children)==='Retry this source');assert.ok(retry);await act(async()=>retry.props.onClick());assert.deepEqual(retried,['same-source']);
 await toggle('Evidence sources and coverage (1)',true);assert.deepEqual(counts,{metadata:0,records:0});
 await toggle('Source A · failed',true);assert.deepEqual(counts,{metadata:0,records:0},'Opening source alone still does not inspect heavyweight data');
}));

test('opening each actual native inspector builds exact original JSON only when all ancestors open',()=>mounted(async({render})=>{
 const {track,counts}=fixture();await render({tracks:[track],onRetry(){}});
 await toggle('Evidence sources and coverage (1)',true);await toggle('Source A · failed',true);
 await toggle('Source metadata and completeness',true);
 assert.equal(counts.metadata,1);assert.equal(counts.records,0);
 const metadata=preTexts().map(value=>JSON.parse(value)).find(value=>value.vcfDataset);assert.deepEqual(metadata,{id:'same-source',label:'Source A',source:'User VCF import',type:'vcf',kind:'custom',status:'failed',error:'Controlled failure A',vcfDataset:{sourceSha256:'A'.repeat(64),sourceChunks:['inert bounded source A']}});
 await toggle('Original source record inspector (first 100; zoom to inspect others)',true);
 const records=preTexts().map(value=>JSON.parse(value)).find(Array.isArray);assert.deepEqual(records,[{id:'record-A',anchor:{assembly:'hg38',contig:'chr1',start0:4,end0:5},original:{literal:'original variant A'}}]);assert.equal(counts.records,1);
 assert.equal(track.features.length,1);assert.equal(track.vcfDataset.sourceChunks[0],'inert bounded source A');
}));

test('an open inspector follows current same-source status updates without silently closing or showing stale JSON',()=>mounted(async({render})=>{
 const {track,counts}=fixture();await render({tracks:[track],onRetry(){}});await toggle('Evidence sources and coverage (1)',true);await toggle('Source A · failed',true);await toggle('Source metadata and completeness',true);
 const before=counts.metadata;await render({tracks:[{...track,status:'retrying',error:'Current diagnostic'}],onRetry(){}});
 assert.equal(detail('Source metadata and completeness').open,true,'Same source status update preserves deliberate inspection');
 const metadata=preTexts().map(value=>JSON.parse(value)).find(value=>value.vcfDataset);assert.equal(metadata.status,'retrying');assert.equal(metadata.error,'Current diagnostic');assert.deepEqual(metadata.vcfDataset.sourceChunks,['inert bounded source A']);assert.ok(counts.metadata>=before);
}));

test('closing outer/source/inspector prevents serialization on later immutable evidence updates',()=>mounted(async({render})=>{
 let {track,counts}=fixture();await render({tracks:[track],onRetry(){}});await toggle('Evidence sources and coverage (1)',true);await toggle('Source A · failed',true);await toggle('Source metadata and completeness',true);await toggle('Original source record inspector (first 100; zoom to inspect others)',true);
 await toggle('Source metadata and completeness',false);await toggle('Original source record inspector (first 100; zoom to inspect others)',false);counts.metadata=0;counts.records=0;track={...track,error:'Updated failure'};await render({tracks:[track],onRetry(){}});assert.deepEqual(counts,{metadata:0,records:0});
 await toggle('Source metadata and completeness',true);await toggle('Source A · failed',false);counts.metadata=0;counts.records=0;track={...track,error:'Updated again'};await render({tracks:[track],onRetry(){}});assert.deepEqual(counts,{metadata:0,records:0});
 await toggle('Source A · failed',true);await toggle('Evidence sources and coverage (1)',false);counts.metadata=0;counts.records=0;await render({tracks:[{...track,error:'Closed outer update'}],onRetry(){}});assert.deepEqual(counts,{metadata:0,records:0});
}));

test('same track ID with different source identity and workspace remount never exposes prior inspector payload',()=>mounted(async({render})=>{
 const a=fixture(),b=fixture('B');await render({tracks:[a.track],onRetry(){}});await toggle('Evidence sources and coverage (1)',true);await toggle('Source A · failed',true);await toggle('Source metadata and completeness',true);
 await render({tracks:[b.track],onRetry(){}});
 assert.ok(preTexts().every(value=>!value.includes('inert bounded source A')),'Old scientific source payload must not survive source replacement');
 // Replacing the scientific source retires expanded heavyweight inspectors;
 // it does not read the replacement just because a prior source was open.
 assert.deepEqual(b.counts,{metadata:0,records:0});
 await render({tracks:[a.track],onRetry(){}},'workspace-B:live');
 const before={...a.counts};await render({tracks:[a.track],onRetry(){}},'workspace-C:live');assert.deepEqual(a.counts,before);assert.equal(preTexts().length,0);
}));
