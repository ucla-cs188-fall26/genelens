import test from 'node:test';import assert from 'node:assert/strict';import React,{act,useMemo} from 'react';import {createRoot} from '@react-three/fiber';import {readFile} from 'node:fs/promises';import {transform} from 'esbuild';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {AutomaticPresentationContext,AutomaticDetails} from '../src/automatic-result-presentation-context.js';import {useWorkspaceField} from '../src/use-workspace-field.js';import {automaticPresentationValue,updateAutomaticPresentation} from '../shared/automatic-result-presentation.js';
const require=createRequire(import.meta.url),modules={};
for(const name of ['MotifPredictionEvidence','VariantConsequenceResults','AnalysisLayerControls']){const url=new URL('../src/'+name+'.jsx',import.meta.url);let source=await readFile(url,'utf8');source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);source+='\nfunction capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}';const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'});modules[name]=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));}
const nodes=(node,predicate,out=[])=>{if(node&&typeof node==='object'){if(predicate(node))out.push(node);for(const child of node.children||[])nodes(child,predicate,out);}return out;};
test('actual motif provenance, variant and layer explanation disclosures retain owned state with standalone fallback',async()=>{
 const actorScope=createVerifiedToolActor("nested-evidence-fixture");
 const priorStorage=globalThis.localStorage,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const saved=new Map();globalThis.localStorage={getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value),removeItem:key=>saved.delete(key)};
 const canvas={width:20,height:20},root=createRoot(canvas);let scenario={kind:'motif',show:true,owned:true},tree;
 const longId='variant-i:'+JSON.stringify(['phased','declared-source'.repeat(30),'sample','PS']);
 const variant=modules.VariantConsequenceResults.default({result:{status:'ready',scope:{},interpretations:[{id:longId,phase:{status:'separate-unphased-alternative'},alleles:[{variantId:'v',alleleIndex:1}],status:'ready'}],unresolved:[],records:[]}});
 const originalVariant=nodes(variant,node=>node.type===AutomaticDetails&&node.props.presentationKey==='variant-item:'+longId)[0];assert.ok(originalVariant);
 function Child(){
  if(scenario.kind==='layer'){
   // Execute the actual outer and nested detail bodies under mounted React
   // hooks. The production layer now owns disclosure/reveal hooks itself.
   const layer=modules.AnalysisLayerControls.default({settings:{motifs:true},states:{},onChange(){},onRun(){}});
   const originalLayer=nodes(layer,node=>node.type?.name==='LayerWhy'&&node.props.id==='motifs')[0];assert.ok(originalLayer);
   tree=originalLayer.type(originalLayer.props);
  }else tree=scenario.kind==='motif'?modules.MotifPredictionEvidence.default.type({hit:{id:'original-hit',score:0,source:'declared'}}):AutomaticDetails(originalVariant.props);
  return null;
 }
 function Harness(){const [record,setRecord]=useWorkspaceField('nested-owner','automatic-result-presentation:studio','input',{});const presentation=useMemo(()=>({detail:(key,initial=false)=>({open:automaticPresentationValue(record,'detail:'+key,initial),onClick:event=>{if(event.target.closest('summary')?.parentElement!==event.currentTarget)return;event.preventDefault();setRecord(previous=>updateAutomaticPresentation(previous,'detail:'+key,value=>!value,initial));}})}),[record,setRecord]);return React.createElement(AutomaticPresentationContext.Provider,{value:scenario.owned?presentation:null},scenario.show?React.createElement(Child,{key:scenario.kind}):null);}
 const render=async patch=>{scenario={...scenario,...patch};await act(async()=>root.render(React.createElement(Harness)));};const click=async()=>act(async()=>tree.props.onClick({target:{closest:()=>({parentElement:'parent'})},currentTarget:'parent',preventDefault(){}}));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});for(const kind of ['motif','variant','layer']){await render({kind,show:true});assert.equal(tree.props.open,false);await click();assert.equal(tree.props.open,true);if(kind==='motif')assert.equal(nodes(tree,node=>node.type==='pre').length,1);await render({show:false});await render({show:true});assert.equal(tree.props.open,true);await render({show:false});}await render({kind:'motif',owned:false,show:true});assert.equal(tree.props.open,false);await click();assert.equal(tree.props.open,true);}finally{await act(async()=>root.unmount());actorScope.retire();if(priorStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=priorStorage;globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
});
