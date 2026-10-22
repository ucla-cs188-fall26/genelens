import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,forwardRef,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
import {structureResidueMapping} from '../shared/protein-context.js';
import {parseStructureCoordinates} from '../shared/structure-coordinates.js';
import {structureCorrespondenceExport} from '../shared/structure-correspondence-export.js';

// Actual source-extracted live component + real mapping/parser/export functions.
// Native host adapter runs child hooks; no provider, geometry or scientific run.
const source=await readFile(new URL('../src/AlphaFoldPanel.jsx',import.meta.url),'utf8');
const start=source.indexOf('function StructureMapping(');assert.ok(start>0);
let serial=0;
function input(length,entryId='SIMULATED-A',withAtom=false){
 let text='data_synthetic\nloop_\n_pdbx_poly_seq_scheme.asym_id\n_pdbx_poly_seq_scheme.entity_id\n_pdbx_poly_seq_scheme.seq_id\n_pdbx_poly_seq_scheme.mon_id\n_pdbx_poly_seq_scheme.auth_seq_num\n_pdbx_poly_seq_scheme.pdb_strand_id\n_pdbx_poly_seq_scheme.pdb_ins_code\n'+Array.from({length},(_,i)=>`A 1 ${i+1} ALA ${i===100?'9001':i+1} X ${i===100?'B':'.'}`).join('\n')+'\n';
 if(withAtom)text+='loop_\n_atom_site.id\n_atom_site.label_atom_id\n_atom_site.type_symbol\n_atom_site.label_alt_id\n_atom_site.label_comp_id\n_atom_site.label_asym_id\n_atom_site.label_entity_id\n_atom_site.label_seq_id\n_atom_site.auth_asym_id\n_atom_site.auth_seq_id\n_atom_site.pdbx_PDB_ins_code\n_atom_site.Cartn_x\n_atom_site.Cartn_y\n_atom_site.Cartn_z\n_atom_site.occupancy\n_atom_site.pdbx_PDB_model_num\n1 CA C A ALA A 1 101 X 9001 B 1 2 3 1 2\n';
 const coordinateMap=parseStructureCoordinates(text),protein='A'.repeat(length);
 return {record:{entryId,uniprotAccession:'P69905',uniprotSequence:protein,uniprotStart:1,uniprotEnd:length,coordinateMap},context:{status:'ready',protein,origin:{revision:1},residues:Array.from({length},(_,i)=>({index:i+1,aminoAcid:'A',codon:'GCT',bases:[0,1,2].map(j=>({working:i*3+j,source:1000+i*3+j,identity:`base-${i*3+j}`}))}))}};
}
async function fixture(length,run){
 const prior={act:globalThis.IS_REACT_ACT_ENVIRONMENT,bindings:globalThis.__structureInventoryBindings},nodes=new Set(),downloads=[],requests=[];let root;
 const Host=forwardRef(function Host({tag,...props},ref){const stable=useRef({});const node=stable.current;node.tag=tag;node.props=props;useLayoutEffect(()=>{nodes.add(node);return()=>nodes.delete(node);},[]);useLayoutEffect(()=>{if(typeof ref==='function'){ref(node);return()=>ref(null);}if(ref){ref.current=node;return()=>{ref.current=null;};}},[ref]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 const host=(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children);
 const original=input(length),snap=structuredClone(original);let props={...original,workspaceId:'workspace-A',readOnly:true,mutationsAllowed:false,onError:message=>{throw Error(message);}};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.__structureInventoryBindings={React,...React,structureResidueMapping,structureCorrespondenceExport,useToolMutationPermission:()=>()=>false,captureStructureQuery:()=>{throw Error('Unexpected capture');},download:(...args)=>downloads.push(args),api:(...args)=>{requests.push(args);throw Error('Unexpected network');},host};
 try{
  const bindings='const {React,useState,useEffect,useLayoutEffect,useRef,useMemo,useCallback,structureResidueMapping,structureCorrespondenceExport,useToolMutationPermission,captureStructureQuery,download,api,host}=globalThis.__structureInventoryBindings;';
  const {code}=await transform(bindings+source.slice(start)+'\nexport {StructureMapping};',{loader:'jsx',format:'esm',jsxFactory:'host',jsxFragment:'React.Fragment'});
  const {StructureMapping}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#structure-inventory-'+(++serial));
  root=createRoot({width:20,height:20});await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(StructureMapping,props)));};
  const text=value=>Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text(value.props.children):value==null?'':String(value);
  const findButton=name=>[...nodes].find(node=>node.tag==='button'&&(node.props['aria-label']===name||text(node.props.children)===name));
  const lists=()=>[...nodes].filter(node=>node.tag==='ul'||node.tag==='ol').map(node=>React.Children.toArray(node.props.children).map(child=>text(child.props.children)));
  const exported=()=>{const button=findButton('Export coordinates and correspondence');assert.ok(button);button.props.onClick();return JSON.parse(downloads.at(-1)[1]);};
  await render({});await run({nodes,text,findButton,lists,render,exported,downloads,requests,original,props:()=>props,unmount:async()=>{await act(async()=>root.unmount());root=null;}});
  assert.deepEqual(original,snap,'inspection/paging must not mutate original correspondence context');assert.deepEqual(requests,[]);
 }finally{if(root)await act(async()=>root.unmount());for(const [key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:prior.act,__structureInventoryBindings:prior.bindings})){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}

test('both bounded live inventories state exact shown total and remaining original mappings',()=>fixture(129,async f=>{
 assert.deepEqual(f.lists().map(rows=>rows.length),[100,100]);
 const copy=[...f.nodes].map(node=>f.text(node.props.children)).join('\n');
 assert.match(copy,/Showing mappings 1–100 of 129/);assert.match(copy,/29 not shown on this page/);
}));

test('shared deliberate paging exposes every original coordinate and genomic correspondence without changing export',()=>fixture(129,async f=>{
 const before=f.exported(),next=f.findButton('Next residue mappings');assert.ok(next);assert.equal(next.props.disabled,false);
 await act(async()=>next.props.onClick());const lists=f.lists();assert.deepEqual(lists.map(rows=>rows.length),[29,29]);
 assert.equal([...f.nodes].find(node=>node.tag==='ol').props.start,101,'native ordinal tracks the displayed inventory page, not a reset to one');
 assert.match(lists[0][0],/^Query 101: missing/);assert.match(lists[0].at(-1),/^Query 129: missing/);
 assert.match(lists[1][0],/^Residue 101 A.*working \[300, 301, 302\].*source \[1300, 1301, 1302\]/);
 assert.match(lists[1].at(-1),/^Residue 129 A/);assert.equal(f.findButton('Next residue mappings').props.disabled,true);
 assert.deepEqual(f.exported(),before);assert.equal(before.mapping.mapped.length,129);assert.deepEqual(before.mapping.mapped[100].bases,f.original.context.residues[100].bases);
 const previous=f.findButton('Previous residue mappings');assert.ok(previous);await act(async()=>previous.props.onClick());assert.deepEqual(f.lists().map(rows=>rows.length),[100,100]);
}));

test('new mapping owner resets shared page and retired callbacks cannot advance its records',()=>fixture(129,async f=>{
 const oldNext=f.findButton('Next residue mappings');assert.ok(oldNext);const oldNextClick=oldNext.props.onClick;await act(async()=>oldNextClick());
 const changed=input(101,'SIMULATED-B');await f.render({...changed,workspaceId:'workspace-B'});
 assert.deepEqual(f.lists().map(rows=>rows.length),[100,100]);await act(async()=>oldNextClick());assert.deepEqual(f.lists().map(rows=>rows.length),[100,100]);
 const current=f.findButton('Next residue mappings');assert.ok(current);const currentClick=current.props.onClick;await act(async()=>currentClick());assert.deepEqual(f.lists().map(rows=>rows.length),[1,1]);assert.match(f.lists()[0][0],/^Query 101: missing/);
 await f.render({context:{status:'unresolved',reason:'No current transcript'}});assert.equal(f.lists().flat().length,0);assert.equal(f.findButton('Next residue mappings'),undefined);
 const unavailableCopy=[...f.nodes].map(node=>f.text(node.props.children)).join('\n');assert.match(unavailableCopy,/Applicability: reference-only/);assert.match(unavailableCopy,/Coordinate availability: sequence-validated/,'structure identity remains known independently of current query applicability');
 await act(async()=>currentClick());assert.equal(f.lists().flat().length,0);assert.equal(f.findButton('Next residue mappings'),undefined);
 await f.render({...f.original,workspaceId:'workspace-A'});await act(async()=>oldNextClick());assert.deepEqual(f.lists().map(rows=>rows.length),[100,100],'ABA does not revive original page capability');
}));

test('later original atom chain author insertion model and altloc remain exact across both inventories and export',()=>fixture(129,async f=>{
 const changed=input(129,'SIMULATED-ATOM',true);await f.render(changed);await act(async()=>f.findButton('Next residue mappings').props.onClick());
 const row=f.lists()[0][0];assert.match(row,/^Query 101: available/);assert.match(row,/chain A, label 101, author 9001B, available, models \[2\], altlocs \[A\]/);
 const exported=f.exported();assert.deepEqual(exported.mapping.mapped[100].coordinates.chains[0].models,[2]);assert.deepEqual(exported.mapping.mapped[100].coordinates.chains[0].alternateLocations,['A']);assert.equal(exported.mapping.mapped[100].coordinates.chains[0].insertionCode,'B');
 assert.deepEqual(exported.coordinateMap,changed.record.coordinateMap);assert.deepEqual(exported.mapping.mapped[100].bases,changed.context.residues[100].bases);
 const retiredClick=f.findButton('Previous residue mappings').props.onClick;await f.unmount();await act(async()=>retiredClick());assert.equal(f.nodes.size,0,'retired unmounted paging action cannot republish native inventory');
}));

test('exact100-residue control retains complete lists and immutable complete export without network',()=>fixture(100,async f=>{
 assert.deepEqual(f.lists().map(rows=>rows.length),[100,100]);assert.match(f.lists()[0].at(-1),/^Query 100: missing/);
 const next=f.findButton('Next residue mappings');assert.ok(!next||next.props.disabled===true);assert.equal(f.exported().mapping.mapped.length,100);
}));
