// Reviewed controlled-only primer restriction and exact input projector extraction; original assertions unchanged.
// Reviewed motif status/result-jump addition only; AST comparison against9588bd4b
// proves original primer/codon/consequence JSX, child and disclosure exactly unchanged.
// Reviewed explicit optional-threshold field replacement only; original extracted transcript branches unchanged.
// Reviewed owned guide/ORF/primer and joint motif settings only; extracted transcript result branches and scientific/action oracles unchanged.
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
import {displayedEdit,reviseSequence} from '../shared/coordinate-model.js';
import {transcriptContext,localConsequences} from '../shared/transcript-consequences.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
// Reviewed d46b6764: only JASPAR catalog ownership/loading changed; the actual
// extracted codon-maps/consequences JSX and disclosure handler are unchanged.
// Reviewed eecc2dc: only primer parent/inner display-demand gating changed;
// the extracted working-transcript JSX/disclosure and scientific modules remain unchanged.
// Reviewed V5 F08 source through 3f4fcc4: pinned construct-edge membership and
// source-triplet codon alignment changed; this fixture exercises that real producer.
// Reviewed 046fb22: exact baseline/current change labels and tuple row keys;
// inventory ownership, pagination and mapping/action science remain intact.
// Reviewed settings anchors/hooks + missing-transcript explanation only;
// extracted working-transcript branches and original assertions unchanged.
// Reviewed complete reference authority/acquisition/worker fences. Extracted
// working-transcript presentation branches and original scientific oracles remain.
// Root reviewed complete publisher-only delta: actual controller metadata hook
// precedes visibility return; transcript producer/JSX/action science unchanged.
// Root reviewed cooperative transcript internals and the exact original-output
// oracle, including malformed Array.from ToLength equivalence. Sync exports
// drain that same implementation; original disclosure/science assertions remain.
// Reviewed qualified completion/local-source separation; original transcript
// disclosure JSX and codon/consequence production oracles remain unchanged.
// Reviewed selected scheduling guard only; ordinary all-model completion,
// disclosure JSX, codon/consequence and original action arguments unchanged.
// Reviewed typed human residue labels and exact native detail only; actual scientific producer pins unchanged.
// Reviewed Automatic's sole motif-label class; transcript disclosure unchanged.
// Reviewed optional genuine reference-input intake/Worker ownership only.
// Original transcript/disclosure subtrees and all scientific producers unchanged.
const pins={'../src/AutomaticAnalysis.jsx':'c5f1d5846abda39d2aa48e647f7c7578def9c2ae','../src/WorkingTranscriptDisclosure.jsx':'52873909c1689d3e92979c4c2c59f23cafc3700f','../shared/transcript-consequences.js':'7c4b01ad5b11f0317b237b1a3e4878fb3b9d54ae','../shared/coordinate-model.js':'f4e5de2f1c15564839ee43f26a7ef470be0df35a'};
for(const [path,pin]of Object.entries(pins)){const bytes=Buffer.from((await readFile(new URL(path,import.meta.url),'utf8')).replace(/\r\n/g,'\n'));// Reviewed actual parsed-input loan activation and existing private physical-borrow retention only.
// Default catalog UI metadata does not restart unchanged science; source/cleanup guards stay intact.
// Reviewed JASPAR scoped controller/Worker loans and same-key transport re-dispatch only.
// Original transcript/primer JSX and science remain unchanged; default intake is null.
assert.equal(createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),pin,`Review actual exercised source before updating ${path}`);}
const source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),found=[];
function visit(node){if(!node||typeof node!=='object')return;if(typeof node.type==='string')found.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}
visit(ast);
function conditional(key){const nodes=found.filter(node=>node.type==='LogicalExpression'&&node.operator==='&&'&&node.right.type==='JSXElement'&&node.right.openingElement.name.name==='details'&&node.right.openingElement.attributes.some(attribute=>attribute.type==='JSXSpreadAttribute'&&attribute.argument.type==='CallExpression'&&attribute.argument.callee.name==='disclosure'&&attribute.argument.arguments[0]?.value===key));assert.equal(nodes.length,1,`Unique actual JSX AST conditional: ${key}`);return source.slice(nodes[0].start,nodes[0].end);}
const disclosures=found.filter(node=>node.type==='VariableDeclarator'&&node.id.name==='disclosure');assert.equal(disclosures.length,1);const disclosure=source.slice(disclosures[0].init.start,disclosures[0].init.end);

function produced(strand){
 const reference='ATG'+'AAA'.repeat(201)+'TAA',state={genome:'custom',chrom:'SIMULATED-working',start:1000,reference,sequence:reference},model={id:'SIMULATED-working-TX',version:'declared-v1',sourceVersion:'SIMULATED-annotation-v1',genome:state.genome,chrom:state.chrom,strand,cdsStart:1000,cdsEnd:1609,geneticCode:1,exons:[{start:1000,end:1609}]},original=structuredClone({state,model}),edit=displayedEdit(reference,{start:3,end:606,sequence:'CCC'.repeat(201),strand:'+'}).payload,revision=reviseSequence(state,edit,`SIMULATED-draft-${strand}`),draft={...state,sequence:reference.slice(0,edit.start)+edit.sequence+reference.slice(edit.end),sequenceRevision:revision},draftBefore=structuredClone(draft),result={transcript:transcriptContext(draft,model),consequences:localConsequences(draft,model)};
 assert.equal(result.transcript.status,'ready');assert.equal(result.consequences.status,'ready');assert.equal(result.transcript.residues.length,203,'Actual producer includes the declared complete terminal codon, not an invented protein convention');assert.equal(result.consequences.changes.length,201);assert.deepEqual(result.transcript.origin,{genome:state.genome,chrom:state.chrom,start:1000,revision:revision.id,transcriptId:model.id});assert.equal(result.transcript.transcript.strand,strand);assert.equal(result.transcript.transcript.sourceVersion,'SIMULATED-annotation-v1');
 const last=result.transcript.residues.at(-1),expected=strand==='+'?{codon:'TAA',aminoAcid:'*',working:[606,607,608],source:[1606,1607,1608]}:{codon:'CAT',aminoAcid:'H',working:[2,1,0],source:[1002,1001,1000]};assert.equal(last.index,203);assert.equal(last.codon,expected.codon);assert.equal(last.aminoAcid,expected.aminoAcid);assert.deepEqual(last.bases.map(base=>base.working),expected.working);assert.deepEqual(last.bases.map(base=>base.source),expected.source);
 const lastChange=result.consequences.changes.at(-1),mapping={baselineResidue:202,currentResidue:202,alignment:'retained-source-triplet'};assert.deepEqual(lastChange,strand==='+'?{residue:202,before:'AAA',after:'CCC',beforeAminoAcid:'K',afterAminoAcid:'P',type:'amino-acid-changing',...mapping}:{residue:202,before:'TTT',after:'GGG',beforeAminoAcid:'F',afterAminoAcid:'G',type:'amino-acid-changing',...mapping});assert.deepEqual({state,model},original);assert.deepEqual(draft,draftBefore);return {result,draft,expected,lastChange};
}
let serial=0;
async function mounted(strand,run){
 const actorScope=createVerifiedToolActor("working-transcript-fixture");
const {result,draft,expected,lastChange}=produced(strand),before=structuredClone({result,draft}),host=createMountedNativeHost(),key='__workingTranscriptDisclosure'+(++serial),prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis[key]=host;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root;
 try{const childSource=(await readFile(new URL('../src/WorkingTranscriptDisclosure.jsx',import.meta.url),'utf8')).replace("from 'react'",'from '+JSON.stringify(pathToFileURL(require.resolve('react')).href)).replace("from '../shared/human-sequence-target.js'",'from '+JSON.stringify(new URL('../shared/human-sequence-target.js',import.meta.url).href)).replace("from '../shared/transcript-change-presentation.js'",'from '+JSON.stringify(new URL('../shared/transcript-change-presentation.js',import.meta.url).href));const childCode=(await transform(`const native=globalThis[${JSON.stringify(key)}].create;`+childSource,{loader:'jsx',format:'esm',jsxFactory:'native'})).code;const childUrl='data:text/javascript;base64,'+Buffer.from(childCode).toString('base64');const body=`import {ResidueMappings,DraftCodonChanges} from ${JSON.stringify(childUrl)};import React from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};import {useWorkspaceField} from ${JSON.stringify(new URL('../src/use-workspace-field.js',import.meta.url).href)};const native=globalThis[${JSON.stringify(key)}].create;export default function View({result}){const [disclosures,setDisclosures]=useWorkspaceField(${JSON.stringify(key)},'automatic-presentation:studio','input',{});const disclosure=${disclosure};return <>${'{'}${conditional('codon-maps')}${'}'}${'{'}${conditional('consequences')}${'}'}</>;}`;const {code}=await transform(body,{loader:'jsx',format:'esm',jsxFactory:'native'}),View=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default,canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(View,{result}))));
  for(const name of ['Codon and source-base mappings','Codon consequences']){const node=host.snapshot().children.find(node=>node.type==='details'&&text(node).startsWith(name));assert.ok(node);let prevented=false;await act(async()=>node.props.onClick({target:{closest:()=>({parentElement:node})},currentTarget:node,preventDefault(){prevented=true;}}));assert.equal(prevented,true);assert.equal(host.snapshot().children.find(node=>node.type==='details'&&text(node).startsWith(name)).props.open,true,'Actual disclosure handler and workspace field open the current section');}
  await run({nodes:()=>host.snapshot().children,expected,lastChange,result,replace:async value=>{await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(View,{result:value}))));},unmount:async()=>{await act(async()=>root.unmount());root=null;}});assert.deepEqual({result,draft},before,'Viewing records must not mutate draft, revision, mapping or scientific outputs');
 }finally{if(root)await act(async()=>root.unmount());actorScope.retire();delete globalThis[key];if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
const text=node=>node.children.join('').replace(/\s+/g,' ').trim();
for(const strand of ['+','-']){
 test(`actual ${strand} working transcript exposes all retained source mappings beyond200`,()=>mounted(strand,async f=>{const rows=()=>f.nodes().filter(node=>node.type==='li'&&/^\d+:/.test(text(node)));assert.equal(rows().length,200);const next=f.nodes().find(node=>node.type==='button'&&text(node)==='Next residue mappings');assert.ok(next,'Retained source mappings beyond200 need a conventional inspection path');await act(async()=>next.props.onClick());assert.equal(rows().length,3);assert.ok(text(rows().at(-1)).startsWith(`203: ${f.expected.codon} → ${f.expected.aminoAcid} · working sequence-local bases [${f.expected.working.map(value=>value+1).join(', ')}] · original source bases [${f.expected.source.map(value=>value+1).join(', ')}]`));assert.ok(f.nodes().some(node=>node.type==='p'&&text(node)===`Working [${f.expected.working.join(', ')}] · source [${f.expected.source.join(', ')}]`),'Exact native mapped arrays retained in disclosure');}));
 test(`actual ${strand} working draft exposes the last of201 retained codon changes`,()=>mounted(strand,async f=>{const rows=()=>f.nodes().filter(node=>node.type==='li'&&/^Baseline residue \d+ → current residue \d+:/.test(text(node)));assert.equal(rows().length,200);const next=f.nodes().find(node=>node.type==='button'&&text(node)==='Next draft codon changes');assert.ok(next,'Retained complete-draft consequences beyond200 need a conventional inspection path');await act(async()=>next.props.onClick());assert.equal(rows().length,1);const change=f.lastChange;assert.equal(text(rows()[0]),`Baseline residue 202 → current residue 202: ${change.before} (${change.beforeAminoAcid}) → ${change.after} (${change.afterAminoAcid}) · ${change.type}`);}));
}

test('working inventories page independently and reset replacement, revision and strand owners',()=>mounted('+',async f=>{
 const button=name=>f.nodes().find(node=>node.type==='button'&&text(node)===name);
 const mappingRows=()=>f.nodes().filter(node=>node.type==='li'&&/^\d+:/.test(text(node)));
 const changeRows=()=>f.nodes().filter(node=>node.type==='li'&&/^Baseline residue \d+ → current residue \d+:/.test(text(node)));
 const retired=button('Next residue mappings').props.onClick;
 await act(async()=>retired());assert.equal(mappingRows().length,3);assert.equal(changeRows().length,200);
 await act(async()=>button('Next draft codon changes').props.onClick());assert.equal(changeRows().length,1);
 const replacement=structuredClone(f.result);await f.replace(replacement);assert.equal(mappingRows().length,200);assert.equal(changeRows().length,200);
 await act(async()=>retired());assert.equal(mappingRows().length,200,'Literal retired callback cannot page replacement');
 await f.replace(f.result);await act(async()=>retired());assert.equal(mappingRows().length,200,'ABA does not revive old owner');
 await act(async()=>button('Next residue mappings').props.onClick());
 f.result.transcript.origin.revision+='-new';await f.replace(f.result);assert.equal(mappingRows().length,200);
 f.result.transcript.origin.revision=f.result.transcript.origin.revision.replace(/-new$/,'');
 await act(async()=>button('Next residue mappings').props.onClick());
 const strand=f.result.transcript.transcript.strand;f.result.transcript.transcript.strand='-';await f.replace(f.result);assert.equal(mappingRows().length,200);f.result.transcript.transcript.strand=strand;
 const beforeUnmount=button('Next residue mappings').props.onClick;await f.unmount();await act(async()=>beforeUnmount());
}));

test('working inventory shrink clamps persistently while valid growth retains page',()=>mounted('+',async f=>{
 const rows=f.result.transcript.residues,copy=rows.slice(),button=name=>f.nodes().find(node=>node.type==='button'&&text(node)===name),visible=()=>f.nodes().filter(node=>node.type==='li'&&/^\d+:/.test(text(node)));
 await act(async()=>button('Next residue mappings').props.onClick());assert.equal(visible().length,3);
 rows.push({...rows.at(-1),index:204});await f.replace(f.result);assert.equal(visible().length,4);
 rows.splice(1);await f.replace(f.result);assert.equal(visible().length,1);assert.equal(button('Previous residue mappings').props.disabled,true);
 rows.splice(0,rows.length,...copy);await f.replace(f.result);assert.equal(visible().length,200,'Growth cannot revive clamped page');
}));
