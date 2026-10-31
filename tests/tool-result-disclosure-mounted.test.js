// Reviewed mode/import/genotype/comparison export lifetime guards only; original native result/export builders retained.
// Reviewed owned Relink/Use-open entry guards only; original native disclosure and raw export builders unchanged.
// Reviewed retired raw input entry guard and guide-kind-only action gating; actual native result disclosures/export bytes unchanged.
// Reviewed sequencing header units and presentation-owned export guards; native result disclosure and original export payload unchanged.
// Reviewed guide-overlay permission disabled/reason only; native result disclosure and export branches unchanged.
// Reviewed feasible-empty and codon coefficient explanatory text only; original native result disclosure/export branches unchanged.
// Reviewed guide selected-row declared site-start display and lazy native record;
// exercised original full/component disclosures and raw export are unchanged.
// Reviewed scoped pending-edit metadata provider and notice beside Run; Run,
// result, solver model and export callbacks/JSX are unchanged.
// Reviewed two input-only additions: sequencing and breeding fields receive same
// original guarded update delegate. Result/model/export JSX unchanged.
import test from 'node:test';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';

import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
// Reviewed auxiliary catalog ownership delta: extracted result disclosures and
// export handler, and the independently pinned disclosure child, are unchanged.
// Reviewed OWNER01 changes only the writer import and one bound-hook declaration;
// exercised result JSON and export handlers are unchanged.
// Reviewed primer form delta adds an import, memoized form owner and input leaf;
// all exercised result disclosure builders and export handlers remain unchanged.
// Reviewed causal draft-lineage bridge changes only input presentation/Reset;
// result disclosure builders and original raw-result export remain unchanged.
// Root reviewed strict dispatch ownership and local flight-state migration;
// extracted result disclosure JSX/builders and raw export handlers are unchanged.
// Root reviewed complete rare-preparation delta: exact raw JSON field patches,
// committed draft guard at initial Run admission only, and the actual leaf.
// Extracted result disclosure builders and original export remain unchanged.
// Reviewed sole further Research delta: tissue preview import and conditional
// child with existing raw-input export. Result builders/export are unchanged.
// Reviewed numeric tissue delta: same initial-only preparation guard and raw
// input change bridge as rare; original result builders/export unchanged.
// Reviewed guide preparation forms and initial codon eligibility delta only;
// result disclosure builders, flux disclosure and original export are unchanged.
// Reviewed six-mode preparation/shared input scope delta; the exercised result
// disclosure JSX/builders, flux disclosure and raw export remain unchanged.
// Reviewed four additional preparation modes/current ancestry declarations;
// exercised result builders, flux disclosure and original raw export unchanged.
// Reviewed parse-before-clear guard; original valid result/export builders stay.
// Reviewed structured-field private publication receipt forwarding only;
// original result disclosure, solver model and export builders unchanged.
// Reviewed opaque structured-fragment hook/props, with original valid Run and
// result disclosure/export unchanged; fragments grant no submission authority.
// Reviewed Research original-writer intent markers and optimizer Confirm-example
// marker only; original result disclosure, solver models and exports unchanged.
// Reviewed additional codon input component and original guarded preparation
// callback only; result/solver model/export expressions remain unchanged.
// Reviewed metabolic/knockout input component imports and guarded callback
// insertions only; result disclosure, solver models and exports unchanged.
// Reviewed haplotype assignment interpretation paragraph only; native result/exports unchanged.
// Reviewed recorded inspection sessions and stable private preparation; full original outputs/exports retained.
// Reviewed mode-strip busy lock exception during readonly recorded inspection only.
// Reviewed GuidePreparationFields junction passes existing original presentation receipts only; no output/export expression changed.
// Reviewed optional typed inspection/pending-admission hooks and guarded Saved/
// recovered routes. Original full/component disclosure and export JSX unchanged.
// Reviewed exact committed-policy token, skipped-render/unmount ACK hooks and
// obsolete local-ref cleanup. All three exercised JSX subtrees byte-identical.
// Reviewed post-Return focus hook/input ref/Saved invoker capture only; all three
// exercised original disclosure/export JSX subtrees remain byte-identical.
// Reviewed exact consumer-cohort ACK effects only; reusable source audit confirms
// all three exercised disclosure/export JSX subtrees remain byte-identical.
// Reviewed neutral missing-method header copy, preserving ancestry's fallback;
// all three original exercised disclosure/export subtrees remain byte-identical.
// Reviewed prepared recorded/private/raw/archive export branches. Original
// disclosures and legacy export packet are unchanged. This fixture explicitly
// exercises optional legacy mode; genuine admitted paths have publisher tests.
// Reviewed two status-header guards for absent legacy inputHash; disclosure,
// result, source and export implementations below are unchanged.
// Reviewed only selected-preview shape guards and mode-specific scalar units.
// Full result, component disclosure and export JSX AST are unchanged.
// Reviewed only the recorded Motif hits container/row preview guard. All three
// original exercised disclosure/export subtrees remain byte-identical.
// Reviewed saved-selection metadata and fresh re-admission only; ENTIRE returned JSX remains byte-identical.
const pins={ResearchPanel:'8a8ed204600128e17e811160e71f1897506b7ac7',OptimizationPanel:'76cc929d231ced57d4494f4060635491b387c1be'};
let serial=0;
function walk(node,found=[]){if(!node||typeof node!=='object')return found;if(node.type)found.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(child=>walk(child,found));else if(value&&typeof value==='object')walk(value,found);return found;}
const text=node=>node.children.join('');
async function fixture(panel,run,{partKey=panel==='ResearchPanel'?'reads':'coverage'}={}){

 const source=await readFile(new URL(`../src/${panel}.jsx`,import.meta.url),'utf8'),nodes=walk(parse(source,{sourceType:'module',plugins:['jsx']}));
 const bytes=Buffer.from(source.replace(/\r\n/g,'\n'));assert.equal(createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),pins[panel],'Review exact exercised panel source before updating pin');
 const details=nodes.filter(node=>node.type==='JSXElement'&&['details','ToolResultDisclosure'].includes(node.openingElement.name.name));
 const full=details.filter(node=>source.slice(node.start,node.end).includes(panel==='ResearchPanel'?'Full run output':'Full result and solver model'));
 const parts=details.filter(node=>source.slice(node.start,node.end).includes('value={result[k]}'));assert.equal(full.length,1);assert.equal(parts.length,1);
 const exportButton=nodes.filter(node=>node.type==='JSXElement'&&node.openingElement.name.name==='button'&&node.openingElement.attributes.some(attribute=>attribute.name?.name==='aria-label'&&attribute.value?.value===(panel==='ResearchPanel'?'Export research result':'Export solution')));assert.equal(exportButton.length,1);const exportHandler=exportButton[0].openingElement.attributes.find(attribute=>attribute.name?.name==='onClick').value.expression;
 const dispatchParts=nodes.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>['dispatchOwner','ownsDispatch'].includes(item.id?.name))||node.type==='ExpressionStatement'&&node.expression.type==='CallExpression'&&node.expression.callee.name==='useInsertionEffect'&&source.slice(node.start,node.end).includes('committedDispatch.current'));assert.equal(dispatchParts.length,3,'Actual dispatch owner/effect/predicate required');const dispatchSource=dispatchParts.map(node=>source.slice(node.start,node.end)).join('\n');
 const key='__toolResultDisclosure'+(++serial),host=createMountedNativeHost(),prior=globalThis.IS_REACT_ACT_ENVIRONMENT,counters=new WeakMap(),exports=[];
 const original={status:'completed',source:{workspaceId:'SIMULATED-A',revision:'r1',strand:'+',domain:'working',genome:'custom',chrom:'SIMULATED'},[partKey]:[{id:'original-row',literal:'ACGT',positions:[0,1,2,3]}],tail:{retained:true}};
 let result=original,root;const mark=value=>{counters.set(value,0);if(value[partKey])counters.set(value[partKey],0);return value;};mark(result);
 // Source-local delegation counts only exact builder identities. Native JSON
 // and renderer serialization are untouched; no toJSON side effects or mocks.
 globalThis[key]={native:host.create,stringify(value,...args){if(counters.has(value))counters.set(value,counters.get(value)+1);return JSON.stringify(value,...args);},download:(name,raw)=>exports.push({name,raw})};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const verifiedActor=createVerifiedToolActor('disclosure-'+key);
 try{
  const childSource=(await readFile(new URL('../src/ToolResultDisclosure.jsx',import.meta.url),'utf8')).replace("from 'react'",'from '+JSON.stringify(pathToFileURL(require.resolve('react')).href));
  const originalChild=Buffer.from((await readFile(new URL('../src/ToolResultDisclosure.jsx',import.meta.url),'utf8')).replace(/\r\n/g,'\n'));assert.equal(createHash('sha1').update(`blob ${originalChild.length}\0`).update(originalChild).digest('hex'),'41a2d466980975bfcc2f9b8c496c6b4efe325431');
  const prefix=`const native=globalThis[${JSON.stringify(key)}].native;const JSON={stringify:(...args)=>globalThis[${JSON.stringify(key)}].stringify(...args)};`;const childCode=(await transform(prefix+childSource,{loader:'jsx',format:'esm',jsxFactory:'native'})).code,childURL='data:text/javascript;base64,'+Buffer.from(childCode).toString('base64');
  const body=`import ToolResultDisclosure from ${JSON.stringify(childURL)};import React from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};import {workspaceFieldStore} from ${JSON.stringify(new URL('../src/workspace-field-owner.js',import.meta.url).href)};const {useMemo,useRef,useInsertionEffect}=React;const native=globalThis[${JSON.stringify(key)}].native;const JSON={stringify:(...args)=>globalThis[${JSON.stringify(key)}].stringify(...args)};const download=(...args)=>globalThis[${JSON.stringify(key)}].download(...args);export default function View({result}){const k=${JSON.stringify(partKey)},kind='SIMULATED-tool',runManifest={module:kind,inputs:{declared:true},id:'original-run'},resultInput={declared:true},ownedInspectionRequired=false,readOnly=false,historical={input:{declared:true}},actorEpoch=workspaceFieldStore.actorVersion(),workspaceId='SIMULATED-A',panelScope=${JSON.stringify(panel==='ResearchPanel'?'research':'optimization')},draftKind=kind,kindIntent=workspaceFieldStore.receipt(workspaceFieldStore.acquire(workspaceId,panelScope,'kind',kind)),inspectionEntry=workspaceFieldStore.acquire(workspaceId,panelScope,'recordInspection',null),currentInspection=workspaceFieldStore.value(inspectionEntry);${dispatchSource}return <>${source.slice(parts[0].start,parts[0].end)}${source.slice(full[0].start,full[0].end)}<button onClick={${source.slice(exportHandler.start,exportHandler.end)}}>Actual export</button></>;}`;
  const {code}=await transform(body,{loader:'jsx',format:'esm',jsxFactory:'native'}),View=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default,canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async value=>{result=value;mark(value);await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(View,{result}))));};await render(original);
  const current=()=>host.snapshot().children,detail=label=>current().find(node=>node.type==='details'&&text(node).startsWith(label)),toggle=async(label,open)=>{const node=detail(label);assert.ok(node);assert.equal(typeof node.props.onToggle,'function','Actual disclosure must own native toggle state');const target={open};await act(async()=>node.props.onToggle({target,currentTarget:target}));};
  await run({original,partKey,fullLabel:panel==='ResearchPanel'?'Full run output':'Full result and solver model',partLabel:partKey[0].toUpperCase()+partKey.slice(1),current,detail,toggle,render,count:value=>counters.get(value),exports,unmount:async()=>{await act(async()=>root.unmount());root=null;},export:async()=>{await act(async()=>current().find(node=>node.type==='button'&&text(node)==='Actual export').props.onClick());}});
 }finally{if(root)await act(async()=>root.unmount());verifiedActor.retire();delete globalThis[key];if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
for(const panel of ['ResearchPanel','OptimizationPanel']){
 test(`${panel} closed full and closed component disclosures perform zero JSON builder work`,()=>fixture(panel,async f=>{assert.equal(f.count(f.original),0,'Closed full result must not serialize');assert.equal(f.count(f.original[f.partKey]),0,'Closed component must not serialize');await f.render(f.original);assert.equal(f.count(f.original),0);assert.equal(f.count(f.original[f.partKey]),0);}));
 test(`${panel} native disclosure state exposes exact current JSON and suspends closed updates`,()=>fixture(panel,async f=>{
  const partLabel=panel==='ResearchPanel'?'reads':'Coverage';await f.toggle(f.fullLabel,true);await f.toggle(partLabel,true);let pre=f.current().filter(node=>node.type==='pre');assert.deepEqual(pre.map(text).sort(),[JSON.stringify(f.original[f.partKey],null,2),JSON.stringify(f.original,null,2)].sort());
  const replacement={...f.original,source:{...f.original.source,workspaceId:'SIMULATED-B',revision:'r2',strand:'-'},[f.partKey]:[{id:'replacement-row',literal:'TGCA',positions:[8,7,6,5]}]};await f.render(replacement);pre=f.current().filter(node=>node.type==='pre');assert.ok(pre.some(node=>text(node)===JSON.stringify(replacement,null,2)),'Open disclosure shows current exact owner, not previous result');assert.ok(pre.every(node=>!text(node).includes('original-row')));
  await f.toggle(f.fullLabel,false);await f.toggle(partLabel,false);const closed={...replacement,[f.partKey]:[{id:'closed-update'}]};await f.render(closed);assert.equal(f.count(closed),0);assert.equal(f.count(closed[f.partKey]),0);await f.toggle(f.fullLabel,true);assert.ok(f.current().some(node=>node.type==='pre'&&text(node)===JSON.stringify(closed,null,2)));
 }));
 test(`${panel} actual export retains complete original output and source lineage`,()=>fixture(panel,async f=>{const before=structuredClone(f.original);await f.export();assert.equal(f.exports.length,1);const parsed=JSON.parse(f.exports[0].raw);assert.deepEqual(parsed.result,before);assert.deepEqual(parsed.manifest,{module:'SIMULATED-tool',inputs:{declared:true},id:'original-run'});assert.deepEqual(parsed.input,{declared:true});assert.deepEqual(f.original,before);}));
 test(`${panel} ignores nested toggles and retired owner callbacks across replacement ABA and unmount`,()=>fixture(panel,async f=>{
  const retired=f.detail(f.fullLabel).props.onToggle;assert.equal(typeof retired,'function');await act(async()=>retired({target:{open:true},currentTarget:{open:true}}));assert.equal(f.count(f.original),0,'Bubbled nested toggle cannot open parent');
  const replacement={...f.original,source:{...f.original.source,revision:'replacement',strand:'-'},[f.partKey]:[{id:'new-owner'}]};await f.render(replacement);const target={open:true};await act(async()=>retired({target,currentTarget:target}));assert.equal(f.count(replacement),0,'Literal old callback cannot open replacement');
  await f.render(f.original);await act(async()=>retired({target,currentTarget:target}));assert.equal(f.count(f.original),0,'ABA does not revive prior callback');
  const beforeUnmount=f.detail(f.fullLabel).props.onToggle;await f.unmount();await act(async()=>beforeUnmount({target,currentTarget:target}));assert.equal(f.count(f.original),0);
 }));
}
test('OptimizationPanel originally-open fluxes remain immediately inspectable',()=>fixture('OptimizationPanel',async f=>{assert.equal(f.detail('Fluxes').props.open,true);assert.ok(f.current().some(node=>node.type==='pre'&&text(node)===JSON.stringify(f.original.fluxes,null,2)));},{partKey:'fluxes'}));
