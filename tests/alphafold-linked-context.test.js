import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useEffect,useInsertionEffect,useLayoutEffect,useRef,useState,useMemo,useSyncExternalStore} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {prepareAnnotatedProtein} from '../shared/protein-context.js';
import {selectHistoricalStructure} from '../shared/structure-observation.js';
import {transform} from 'esbuild';
import {useScientificDestination,useScientificDestinationContext} from '../src/scientific-destination-context.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {isAF3SeedDraftValue,validAF3SeedDraft} from '../shared/af3-seed-draft.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {useOwnedNumericDraft} from '../src/use-owned-numeric-draft.js';
import {writeWorkspaceToolUserDraft,writeWorkspaceToolDerivedDraft} from '../src/use-workspace-field.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';

// Mount the production component's complete hook/effect body. Its visual tree
// and external services are isolated; lookup ownership and async callbacks are
// the actual production implementation.
const source=await readFile(new URL('../src/AlphaFoldPanel.jsx',import.meta.url),'utf8');
const start=source.indexOf('export default function AlphaFoldPanel('),end=source.indexOf('  return <section className="optimization alphafold-panel">',start);
assert.ok(start>=0&&end>start);
const body=source.slice(start,end).replace('export default function','function')+'capture({accession,records,selectedAlignment,structureEvidence,structureCorrespondences,lookup,setAccession,setAccessionLinked,setSelectedAlignment});return null;}return AlphaFoldPanel;';
const savedStart=source.indexOf('export function SavedStructureEvidence('),savedEnd=source.indexOf('\nfunction StructureMapping(',savedStart);
const savedCode=(await transform(source.slice(savedStart,savedEnd).replace('export function','function'),{loader:'jsx',format:'cjs'})).code;
function nodes(tree){if(!tree||typeof tree!=='object')return [];if(typeof tree.type==='function')return nodes(tree.type(tree.props));return [tree,...React.Children.toArray(tree.props?.children).flatMap(nodes)];}
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};

async function mounted(run,{manual=false,historical=false,savedEvidence=[],savedCorrespondences=[{id:'saved-correspondence'}],structureEnabled=true}={}){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const actor=createVerifiedToolActor('linked-context-actor');
 const requests=[],lookups=[],errors=[],seed=new Map([['accession',manual?'MANUAL':''],['accessionLinked',!manual],['records',manual?[{entryId:'manual-record'}]:null],['selectedAlignment',manual?{jobId:'manual-alignment'}:null]]);
 const downloads=[],SavedView=Function('React','useState','selectHistoricalStructure','download',savedCode+';return SavedStructureEvidence;')(React,useState,selectHistoricalStructure,(...args)=>downloads.push(args));
 let current,savedView,props={work:{id:'w',state:{name:'Document',sequence:'ACGT'},structureEvidence:savedEvidence,structureCorrespondences:savedCorrespondences},readOnly:historical,replaySnapshot:historical?{key:'past',revision:1,at:1}:null,structureEnabled,proteinContext:{verifiedAccession:true,accession:'P12345',status:'unresolved'},onError:error=>errors.push(error)};
 const env={isAF3SeedDraftValue,validAF3SeedDraft,declaredSourceVersion,useOwnedNumericDraft,writeWorkspaceToolUserDraft,writeWorkspaceToolDerivedDraft,React,useEffect,useLayoutEffect,useRef,useState,prepareAnnotatedProtein,capture:value=>{current=value;},useToolMutationPermission:()=>()=>()=>true,useScopedFileImport:()=>()=>{},useWorkspaceField:(_owner,_panel,key,initial)=>useState(()=>seed.has(key)?seed.get(key):initial),useSubmissionIdentity:()=>({}),useWorkspaceJobs:()=>({jobs:[],similarity:[]}),workspaceJobs:{ensure(){},refresh:async()=>{}},api:(url,payload)=>{requests.push({url,payload});if(url.startsWith('/alphafold/database/')){const gate=deferred();lookups.push({url,...gate});return gate.promise;}return Promise.resolve(url.endsWith('/structure-evidence')?savedEvidence:{});},historicalStructureEvidence:items=>items,historicalStructureCorrespondences:items=>items,archiveSupplement:()=>[],historicalProviderJobs:items=>items,validReplayCutoff:()=>true};
 env.useMemo=useMemo;
 env.useInsertionEffect=useInsertionEffect;env.useSyncExternalStore=useSyncExternalStore;env.workspaceFieldStore=workspaceFieldStore;
 // Execute the real default-no-provider focus hook in the extracted hook body;
 // no destination is admitted and lookup/state assertions remain unchanged.
 env.useScientificDestination=useScientificDestination;env.useScientificDestinationContext=useScientificDestinationContext;
 env.capture=value=>{current=value;savedView=SavedView({evidence:value.structureEvidence,correspondences:value.structureCorrespondences});};
 const Component=Function(...Object.keys(env),body)(...Object.values(env)),canvas={width:20,height:20},root=createRoot(canvas);
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Component,props)));};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({get current(){return current;},get savedView(){return savedView;},downloads,requests,lookups,errors,props,render,async settle(index,value,reject=false){await act(async()=>{lookups[index][reject?'reject':'resolve'](value);await Promise.resolve();});}});}
 finally{for(const lookup of lookups)lookup.resolve([]);await act(async()=>root.unmount());actor.retire();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}

test('production linked lookup clears derived accession and records when verified context disappears without deleting saved evidence',()=>mounted(async f=>{
 assert.equal(f.lookups.length,1);await f.settle(0,[{entryId:'derived-A'}]);assert.equal(f.current.accession,'P12345');assert.deepEqual(f.current.records,[{entryId:'derived-A'}]);await act(async()=>f.current.setSelectedAlignment({jobId:'prior'}));
 await f.render({proteinContext:{status:'unresolved',verifiedAccession:false,accession:'UNVERIFIED'}});assert.equal(f.current.accession,'');assert.equal(f.current.records,null);assert.equal(f.current.selectedAlignment,null);assert.equal(f.lookups.length,1);assert.deepEqual(f.current.structureEvidence,[{record:{entryId:'saved'}}]);assert.deepEqual(f.current.structureCorrespondences,[{id:'saved-correspondence'}]);assert.deepEqual(f.errors,[]);assert.equal(f.requests.some(request=>request.payload!==undefined),false);
},{savedEvidence:[{record:{entryId:'saved'}}]}));

test('production missing linked context suppresses late success and error then accepts a new verified lookup',async()=>{
 for(const failure of [false,true])await mounted(async f=>{
  await f.render({proteinContext:null});assert.equal(f.current.accession,'');await f.settle(0,failure?Error('old lookup failed'):[{entryId:'late-A'}],failure);assert.equal(f.current.records,null);assert.deepEqual(f.errors,[]);
  await f.render({proteinContext:{status:'unresolved',verifiedAccession:true,accession:'Q99999'}});assert.equal(f.lookups.length,2);assert.equal(f.current.accession,'Q99999');await f.settle(1,[{entryId:'current-B'}]);assert.deepEqual(f.current.records,[{entryId:'current-B'}]);
 });
});

test('production missing context preserves manually owned accession, records and alignment',()=>mounted(async f=>{
 await f.render({proteinContext:null});assert.equal(f.current.accession,'MANUAL');assert.deepEqual(f.current.records,[{entryId:'manual-record'}]);assert.deepEqual(f.current.selectedAlignment,{jobId:'manual-alignment'});assert.equal(f.lookups.length,0);
},{manual:true}));

test('valid initial linked context preserves saved evidence hydration when automatic structure lookup is disabled',()=>mounted(async f=>{
 assert.equal(f.current.accession,'P12345');assert.deepEqual(f.current.records,[{entryId:'saved-A',uniprotAccession:'P12345'}]);assert.equal(f.lookups.length,0);assert.deepEqual(f.current.structureEvidence,[{record:{entryId:'saved-A',uniprotAccession:'P12345'}}]);assert.deepEqual(f.errors,[]);
},{structureEnabled:false,savedEvidence:[{record:{entryId:'saved-A',uniprotAccession:'P12345'}}]}));

test('changed valid linked accession retires hydrated A records even with lookup disabled while recorded A remains accessible',()=>mounted(async f=>{
 assert.deepEqual(f.current.records,[{entryId:'saved-A',uniprotAccession:'P12345'}]);await act(async()=>f.current.setSelectedAlignment({jobId:'alignment-A'}));const requestCount=f.requests.length;
 await f.render({proteinContext:{status:'unresolved',verifiedAccession:true,accession:'Q99999'}});assert.equal(f.current.accession,'Q99999');assert.equal(f.current.records,null);assert.equal(f.current.selectedAlignment,null);assert.equal(f.lookups.length,0);assert.equal(f.requests.length,requestCount);assert.deepEqual(f.current.structureEvidence,[{record:{entryId:'saved-A',uniprotAccession:'P12345'}}]);assert.ok(nodes(f.savedView).some(node=>node.type==='h4'&&node.props.children==='saved-A'));
},{structureEnabled:false,savedEvidence:[{record:{entryId:'saved-A',uniprotAccession:'P12345'}}]}));

test('production historical panel never clears saved fields or starts live lookup for linked missing context',()=>mounted(async f=>{
 assert.equal(f.current.accession,'');assert.equal(f.lookups.length,0);assert.equal(f.requests.length,0);await act(async()=>{f.current.setAccession('historical accession');f.current.setSelectedAlignment({jobId:'historical'});});await f.render({proteinContext:null});assert.equal(f.current.accession,'historical accession');assert.deepEqual(f.current.selectedAlignment,{jobId:'historical'});assert.equal(f.requests.length,0);
},{historical:true}));

test('actual recorded evidence disclosure remains accessible after linked context clears without lookup or field mutation',async()=>{
 const evidence=Array.from({length:24},(_,index)=>({id:'e'+index,record:{entryId:'entry-'+index},recordedAt:'2026-01-01T00:00:00Z',origin:{revision:2},content:'Recorded coordinate evidence'}));
 const correspondence={id:'correspondence-only',entryId:'entry-only-correspondence',evidenceId:'unavailable',coordinateMapHash:'original-hash',recordedAt:'2026-01-01T00:00:00Z',retrievalOrigin:{revision:2},queryOrigin:{revision:3},mapping:{status:'reference-only',mapped:[],unavailable:[]}};
 const original=structuredClone({evidence,correspondence});
 await mounted(async f=>{
  await f.render({proteinContext:null});const requestCount=f.requests.length,fields={accession:f.current.accession,records:f.current.records,alignment:f.current.selectedAlignment};
  let tree=nodes(f.savedView);assert.equal(tree.find(node=>node.type==='details').props['aria-label'],'Saved structure evidence');assert.match(tree.find(node=>node.type==='p').props.children,/Recorded snapshots, not the current protein context/);assert.equal(tree.filter(node=>node.type==='article').length,20);
  const more=tree.find(node=>node.type==='button'&&String(node.props.children).startsWith('Show 20 more'));assert.ok(more);await act(async()=>more.props.onClick());tree=nodes(f.savedView);assert.equal(tree.filter(node=>node.type==='article').length,25,'canonical entry IDs deduplicate stored records and include correspondence-only artifacts');
  assert.ok(tree.some(node=>node.type==='h4'&&node.props.children==='entry-only-correspondence'));assert.ok(tree.some(node=>node.type==='p'&&React.Children.toArray(node.props.children).join('').includes('Original coordinate artifact unavailable')));
  const exportEvidence=tree.find(node=>node.type==='button'&&node.props.children==='Export stored structure evidence');await act(async()=>exportEvidence.props.onClick());assert.deepEqual(JSON.parse(f.downloads[0][1]),evidence[0]);assert.equal(f.requests.length,requestCount);assert.deepEqual({accession:f.current.accession,records:f.current.records,alignment:f.current.selectedAlignment},fields);assert.equal(f.current.records,null);assert.deepEqual({evidence,correspondence},original);
 },{structureEnabled:false,savedEvidence:[...evidence,evidence[0]],savedCorrespondences:[correspondence]});
 assert.match(source,/!readOnly&&<SavedStructureEvidence evidence=\{evidence\} correspondences=\{correspondences\}/);assert.doesNotMatch(source.slice(savedStart,savedEnd),/StructureMapping|proteinContext|\bapi\(/);
});
