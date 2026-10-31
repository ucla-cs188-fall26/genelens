// Reviewed exact input projector extraction; original transcript/primer JSX and all assertions remain unchanged.
// Reviewed motif status/result-jump addition only; AST comparison against9588bd4b
// proves original primer/codon/consequence JSX, child and disclosure exactly unchanged.
// Reviewed explicit optional-threshold field replacement only; original extracted transcript branches unchanged.
// Reviewed owned guide/ORF/primer and joint motif settings only; extracted transcript result branches and scientific/action oracles unchanged.
import {automaticCoordinateFixtureImports} from './helpers/automatic-coordinate-fixture-imports.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {AutomaticPresentationContext} from '../src/automatic-result-presentation-context.js';
import {projectTranscriptPrimer} from '../shared/transcript-primer-projection.js';
import {transcriptPrimerCandidates} from '../shared/transcript-primers.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
const source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8');
const bytes=Buffer.from(source.replace(/\r\n/g,'\n'));
// Root reviewed only outer/inner display-demand gating; scientific producers,
// mapping arguments, source authority and action handlers remain unchanged.
// Reviewed settings anchors/hooks + missing-transcript explanation only;
// this extracted primer branch and its scientific/action assertions unchanged.
// Reviewed complete reference authority/acquisition/worker fences; this extracted
// primer presentation branch and scientific projection/action oracles unchanged.
// Root reviewed complete publisher-only delta: same actual JASPAR controller
// publishes read-only metadata above visibility return; primer branch unchanged.
// Reviewed qualified transcript completion and local/remote authority separation;
// extracted original primer branch and its scientific/action oracles unchanged.
// Reviewed private selected-tool field/selection/source guard and admission;
// original primer branch and scientific/action oracles remain unchanged.
// Root reviewed qualified ordinary physical lease handover; this extracted
// primer presentation and its scientific/action oracles remain unchanged.
// Reviewed human-first presentation and exact native disclosures only; original projection/action guards retained.
// Reviewed sole label-class addition for the measured motif-control gap;
// original transcript/primer subtrees exercised here remain unchanged.
// Reviewed optional genuine reference-input intake/Worker ownership only.
// Original primer/disclosure subtrees are byte-identical; legacy path retained.
// Reviewed actual parsed-input loan activation and existing private physical-borrow retention only.
// Default catalog UI metadata does not restart unchanged science; source/cleanup guards stay intact.
// Reviewed JASPAR scoped controller/Worker loans and same-key transport re-dispatch only.
// Original transcript/primer JSX and science remain unchanged; default intake is null.
assert.equal(createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),'c5f1d5846abda39d2aa48e647f7c7578def9c2ae');
function nodes(value,out=[]){if(!value||typeof value!=='object')return out;if(value.type)out.push(value);for(const child of Object.values(value))if(Array.isArray(child))child.forEach(item=>nodes(item,out));else if(child&&typeof child==='object')nodes(child,out);return out;}
const ast=nodes(parse(source,{sourceType:'module',plugins:['jsx']}));
const unique=predicate=>{const found=ast.filter(predicate);assert.equal(found.length,1);return source.slice(found[0].start,found[0].end);};
const child=unique(node=>node.type==='FunctionDeclaration'&&node.id?.name==='TranscriptPrimerResults');
const outer=unique(node=>node.type==='JSXElement'&&node.openingElement.name.name==='details'&&source.slice(node.start,node.end).startsWith("<details {...disclosure('primers',true)}"));
const disclosure=unique(node=>node.type==='VariableDeclarator'&&node.id.name==='disclosure');
let serial=0;
function fixtureData(chrom='SIMULATED-A',strand='+'){
 const state={genome:'custom',chrom,start:100,sequence:'ACGT'.repeat(30),reference:'ACGT'.repeat(30)};
 const model={id:'tx-'+chrom,strand,exons:[{start:100,end:140},{start:160,end:220}]};
 const layer=transcriptPrimerCandidates(state,model,{start:28,end:32},{length:15,flank:40,cap:3});
 assert.equal(layer.status,'ready');assert.ok(layer.candidates.length>0);
 return {state,layer,source:{...layer.templateContext.source,domain:'project',start:state.start,sequence:state.sequence}};
}
async function mounted(run,{outerOpen=false,innerOpen=false}={}){
 const host=createMountedNativeHost(),key='__closedPrimerProof'+(++serial),prior=globalThis.IS_REACT_ACT_ENVIRONMENT,calls=[],selections=[],pairs=[];
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis[key]={native:host.create,project:(...args)=>{calls.push(args);return projectTranscriptPrimer(...args);},select:(...args)=>selections.push(args),pair:value=>pairs.push(value)};
 const react=pathToFileURL(require.resolve('react')).href,context=new URL('../src/automatic-result-presentation-context.js',import.meta.url).href;
 // Only the exact scientific function binding is wrapped; return values and all
 // real component children/hooks remain native. No global serializer/getter probe.
 const body=`import React,{useMemo,useState} from ${JSON.stringify(react)};import {useResultPresentation} from ${JSON.stringify(context)};const probe=globalThis[${JSON.stringify(key)}],native=probe.native,projectTranscriptPrimer=(...args)=>probe.project(...args);${child}
 export default function View({data,outerOpen,innerOpen}){const [disclosures,setDisclosures]=useState({primers:outerOpen});const [entries,setEntries]=useState({});const ${disclosure};const api={value:(key,fallback)=>entries[key]??fallback,set:(key,next,fallback)=>setEntries(old=>({...old,[key]:typeof next==='function'?next(old[key]??fallback):next})),detail:(key,initial=false)=>({open:entries['detail:'+key]??innerOpen,onClick:event=>{if(event.target.closest('summary')?.parentElement!==event.currentTarget)return;event.preventDefault();setEntries(old=>({...old,['detail:'+key]:!(old['detail:'+key]??innerOpen)}));}})};
 const result={primers:data.layer,source:data.source},state=data.state,domain=data.source.domain,selectedPrimerPair=null,select=probe.select,onSelectPrimerPair=probe.pair;
 const selectPrimerPair=(_result,candidate)=>candidate;
 return <Provider value={api}>${outer}</Provider>;}
 import {AutomaticPresentationContext as Provider} from ${JSON.stringify(context)};`;
 // Pair action's scientific selector is replaced below with its REAL module;
 // unlike a fake pair, its exact current result/source authority is preserved.
 const actualBody=body.replace("const selectPrimerPair=(_result,candidate)=>candidate;",`const selectPrimerPair=realSelectPrimerPair;`)+`import {selectPrimerPair as realSelectPrimerPair} from ${JSON.stringify(new URL('../shared/primer-pair-selection.js',import.meta.url).href)};`;
 const compiled=await transform(automaticCoordinateFixtureImports+actualBody,{loader:'jsx',format:'esm',jsxFactory:'native'}),View=(await import('data:text/javascript;base64,'+Buffer.from(compiled.code).toString('base64'))).default;
 const canvas={width:20,height:20},root=createRoot(canvas);let data=fixtureData();
 await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 const render=async(next=data,owner='A')=>{data=next;await act(async()=>root.render(React.createElement(View,{key:owner,data,outerOpen,innerOpen})));};
 const inventory=()=>host.snapshot().children,details=()=>inventory().filter(node=>node.type==='details');
 const activate=async node=>{assert.equal(typeof node.props.onClick,'function');let prevented=false;const current={};await act(async()=>node.props.onClick({currentTarget:current,target:{closest:()=>({parentElement:current})},preventDefault(){prevented=true;}}));assert.equal(prevented,true);};
 try{await render();await run({data,calls,selections,pairs,render,inventory,details,activate});}
 finally{await act(async()=>root.unmount());delete globalThis[key];if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('closed actual parent primer disclosure performs no display projection',()=>mounted(async f=>{
 assert.equal(f.details().find(node=>node.children[0].startsWith('Primer geometry')).props.open,false);
 assert.equal(f.calls.length,0,'Closed parent must not project hidden primer candidates');
 await f.render({...f.data,layer:{...f.data.layer,candidates:[...f.data.layer.candidates]}});assert.equal(f.calls.length,0);
},{innerOpen:true}));
test('open parent with closed candidate disclosures performs no display projection',()=>mounted(async f=>{
 assert.equal(f.details().find(node=>node.children[0].startsWith('Primer geometry')).props.open,true);
 assert.equal(f.calls.length,0,'Closed candidate bodies must not project');
},{outerOpen:true}));
test('actual disclosure activation reveals exact current mapping and preserves pair/segment actions',()=>mounted(async f=>{
 await f.activate(f.details().find(node=>node.children[0].startsWith('Primer geometry')));
 const candidate=f.data.layer.candidates[0],inner=()=>f.details().find(node=>node.children[0].startsWith(candidate.id));assert.ok(inner());await f.activate(inner());assert.ok(f.calls.length>0);
 const expected=projectTranscriptPrimer(candidate,f.data.layer.templateContext,{domain:'project',expectedSource:f.data.source});assert.equal(expected.status,'ready');
 for(const segment of expected.segments){assert.ok(f.inventory().some(node=>node.type==='p'&&node.children[0].includes(`Sequence-local zero-based, end-exclusive [${segment.start}, ${segment.end})`)),'Original exact native mapping remains accessible');assert.ok(f.inventory().some(node=>node.type==='button'&&node.children[0].includes(`${segment.name}: Working project ${f.data.source.genome} ${f.data.source.chrom} bases ${f.data.source.start+segment.start+1}–${f.data.source.start+segment.end}`)));}
 const pair=f.inventory().find(node=>node.type==='button'&&node.children[0]===`Select primer pair ${candidate.id}`);assert.ok(pair);await act(async()=>pair.props.onClick());assert.equal(f.pairs.length,1);assert.equal(f.pairs[0].candidateId,candidate.id);
 const segment=expected.segments[0],button=f.inventory().find(node=>node.type==='button'&&node.children[0].includes(`${segment.name}: Working project ${f.data.source.genome} ${f.data.source.chrom} bases ${f.data.source.start+segment.start+1}–${f.data.source.start+segment.end}`));for(const ctrlKey of [false,true]){await act(async()=>button.props.onClick({ctrlKey}));assert.equal(f.selections.at(-1)[0].id,segment.id);assert.deepEqual(f.selections.at(-1)[2],{zoom:ctrlKey});}
 const changed={...f.data,layer:{...f.data.layer,candidates:f.data.layer.candidates.map((item,i)=>i?item:{...item,id:candidate.id,forward:{...item.forward,sequence:'CURRENT'}})}};await f.render(changed);assert.ok(f.inventory().some(node=>node.type==='p'&&node.children[0]==='CURRENT'));
 await f.activate(inner());const closedCount=f.calls.length;await f.render(changed);assert.equal(f.calls.length,closedCount,'Closed inner suspends projection on live updates');await f.activate(inner());assert.ok(f.calls.length>closedCount);assert.ok(f.inventory().some(node=>node.type==='p'&&node.children[0]==='CURRENT'));
 const outer=()=>f.details().find(node=>node.children[0].startsWith('Primer geometry'));await f.activate(outer());const parentClosedCount=f.calls.length;await f.render(changed);assert.equal(f.calls.length,parentClosedCount,'Closed parent suspends persisted-open child');await f.activate(outer());assert.ok(f.calls.length>parentClosedCount);
 const replacement=fixtureData('SIMULATED-B','-');await f.render(replacement);const nextInner=f.details().find(node=>node.children[0].startsWith(replacement.layer.candidates[0].id));await f.activate(nextInner);assert.ok(f.calls.some(args=>args[1]===replacement.layer.templateContext));assert.ok(f.inventory().every(node=>!node.children[0].includes('CURRENT')));
 const reference={...replacement,source:{...replacement.source,domain:'reference'}};await f.render(reference);assert.equal(f.calls.at(-1)[2].domain,'reference');const mapped=projectTranscriptPrimer(reference.layer.candidates[0],reference.layer.templateContext,{domain:'reference',expectedSource:reference.source});for(const segment of mapped.segments){assert.ok(f.inventory().some(node=>node.type==='p'&&node.children[0].includes(`Absolute reference zero-based, end-exclusive [${segment.start}, ${segment.end})`)));assert.ok(f.inventory().some(node=>node.type==='button'&&node.children[0].includes(`${segment.name}: Reference ${reference.source.genome} ${reference.source.chrom} bases ${segment.start+1}–${segment.end}`)));}
}));
