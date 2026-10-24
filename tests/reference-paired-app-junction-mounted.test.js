import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import React,{act,useMemo} from 'react';
import {createRoot} from '@react-three/fiber';
import {useReferenceScientificScope} from '../src/use-reference-scientific-scope.js';
import {initialState,applyAction} from '../shared/model.js';

// Optional author review snapshot; root verification reads the actual App file.
const source=await readFile(process.env.BIOLENS_APP_ACTIVATION_SOURCE||new URL('../src/App.jsx',import.meta.url),'utf8');
const ast=parse(source,{sourceType:'module',plugins:['jsx']}),body=ast.program.body.find(node=>node.type==='ExportDefaultDeclaration').declaration.body.body;
const names=['referenceScientificGeneration','referenceScientificOwner','referenceScientificScope','referenceSequenceScope'];
const nodes=names.map(name=>body.find(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name===name)));
assert.ok(nodes.every(Boolean),'actual App must define both explicit scope lifetimes');
const viewport=body.find(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.init?.callee?.name==='useReferenceViewport')).declarations[0];
assert.equal(viewport.id.type,'ObjectPattern');
assert.deepEqual(viewport.id.properties.map(prop=>[prop.key.name,prop.value.name]),[['scientific','referenceAccess'],['read','referenceReadAccess']]);
const options=viewport.init.arguments[0].properties;
assert.equal(options.find(prop=>prop.key?.name==='accessMode').value.value,'paired');
assert.equal(options.find(prop=>prop.key?.name==='readOwner').value.name,'referenceSequenceScope');
assert.equal(options.find(prop=>prop.key?.name==='scientificOwner').value.name,'referenceScientificScope');
let child=null;function visit(node){if(!node||typeof node!=='object')return;if(node.type==='JSXOpeningElement'&&node.name?.name==='AutomaticAnalysis')child=node;for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}visit(ast);
for(const name of ['referenceAccess','referenceReadAccess'])assert.equal(child.attributes.find(attr=>attr.name?.name===name).value.expression.name,name);
const useActualScopes=new Function('useMemo','useReferenceScientificScope',`return function(props){const {referenceAuthority,loadGeneration,historyIndex,work,workRef,committedDraftAcceptance}=props;${nodes.map(node=>source.slice(node.start,node.end)).join('\n')}return {scientific:referenceScientificScope,read:referenceSequenceScope};}`)(useMemo,useReferenceScientificScope);

async function fixture(run){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const state=applyAction(initialState(),{type:'load',payload:{genome:'hg38',chrom:'chr1',start:20,sequence:'N'.repeat(20),source:'UCSC',tracks:[{id:'b',source:'UCSC',assembly:'hg38',sourceTrack:'conservation',type:'bigWig',features:[]}]}});
 let work={id:'workspace',state,initial:state,revision:0,events:[]},live=true,current,root;
 const props={referenceAuthority:{isCurrent:()=>live},loadGeneration:{current:0},historyIndex:null,work,workRef:{current:work},committedDraftAcceptance:{current:{historyIndex:null}}};
 function Probe(){current=useActualScopes(props);return null;}
 const render=async()=>{props.work=work;await act(async()=>root.render(React.createElement(Probe)));};
 const append=(type,payload)=>{const event={id:'event-'+(work.revision+1),type,payload};work={...work,state:applyAction(work.state,event),events:[...work.events,event],revision:work.revision+1};props.workRef.current=work;};
 try{root=createRoot({width:10,height:10});await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render();await run({props,append,render,retire:()=>{live=false;},get current(){return current;}});}
 finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('actual App scope expressions preserve read on B metadata while full scientific scope retires',()=>fixture(async f=>{
 const before=f.current;f.append('overlay',{key:'b',enabled:false});assert.equal(before.scientific.isCurrent(),false);assert.equal(before.read.isCurrent(),true);
 await f.render();assert.equal(f.current.read,before.read);assert.notEqual(f.current.scientific,before.scientific);assert.equal(f.current.scientific.isCurrent(),true);
 f.append('edit',{start:0,end:1,sequence:'A'});f.append('edit',{start:0,end:1,sequence:'N'});assert.equal(f.current.read.isCurrent(),false);assert.equal(f.current.scientific.isCurrent(),false);
}));

for(const reason of ['actor','load','history'])test('actual App paired scope expressions deny '+reason+' before React',()=>fixture(async f=>{
 const before=f.current;if(reason==='actor')f.retire();else if(reason==='load')f.props.loadGeneration.current++;else f.props.committedDraftAcceptance.current={historyIndex:0};
 assert.equal(before.read.isCurrent(),false);assert.equal(before.scientific.isCurrent(),false);
}));
