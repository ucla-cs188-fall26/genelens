import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {AutomaticPresentationContext} from '../src/automatic-result-presentation-context.js';
import {automaticCoordinateFixtureImports} from './helpers/automatic-coordinate-fixture-imports.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
const require=createRequire(import.meta.url),source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8'),start=source.indexOf('function ResultList(');assert.ok(start>0);
const imports=`import React from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};import {useResultPresentation} from ${JSON.stringify(new URL('../src/automatic-result-presentation-context.js',import.meta.url).href)};import {orfCandidateDisclosure} from ${JSON.stringify(new URL('../shared/orf-candidate-presentation.js',import.meta.url).href)};`;
const {code}=await transform(automaticCoordinateFixtureImports+imports+source.slice(start)+`function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}export function Mounted(props){globalThis.__humanAnalysisRows=ResultList(props);return null;}`,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const Native=(await import(await actualJsxCompiler()(new URL('../src/AnalysisCoordinatePresentation.jsx',import.meta.url)))).NativeAnalysisCoordinates;
const nodes=value=>value&&typeof value==='object'?[value,...(value.children||[]).flatMap(nodes)]:[];
const text=value=>typeof value==='string'||typeof value==='number'?String(value):value&&typeof value==='object'?(value.children||[]).map(text).join(''):'';
test('actual automatic result rows show original source human bases while original callbacks and exact native details remain unchanged',async()=>{
 const priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,priorTree=globalThis.__humanAnalysisRows;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),calls=[],saves=[],source=Object.freeze({domain:'project',genome:'custom',chrom:'original',start:100,sequence:'A'.repeat(100)}),item=Object.freeze({id:'original',name:'Original hit',start:2,end:4,strand:'-',unknown:{scientific:'preserved'}}),before=JSON.stringify(item),api={value:(_key,fallback)=>fallback,set(){},detail:()=>({open:true})};
 const render=props=>act(async()=>root.render(React.createElement(AutomaticPresentationContext.Provider,{value:api},React.createElement(Mounted,{slot:'guides',items:[item],source,onSelect:(...args)=>calls.push(args),onAnnotate:hit=>saves.push(hit),...props}))));
 try{await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();const buttons=nodes(globalThis.__humanAnalysisRows).filter(node=>node.type==='button'),inspect=buttons[0];assert.match(text(inspect),/Working project custom original bases 103–104/);assert.doesNotMatch(text(inspect),/\[2, 4\)/);await act(async()=>inspect.props.onClick({ctrlKey:false}));await act(async()=>inspect.props.onClick({ctrlKey:true}));await act(async()=>buttons.find(node=>text(node)==='Save hit as annotation').props.onClick());assert.equal(calls[0][0],item);assert.equal(calls[1][0],item);assert.deepEqual(calls.map(row=>row[1]),[{zoom:false},{zoom:true}]);assert.equal(saves[0],item);assert.equal(JSON.stringify(item),before);
 const disclosure=nodes(globalThis.__humanAnalysisRows).find(node=>node.type?.name==='NativeAnalysisCoordinates');assert.equal(disclosure.props.record,item);assert.equal(disclosure.props.source,source);const html=renderToStaticMarkup(React.createElement(Native,disclosure.props));assert.match(html,/<details[^>]*><summary>Native coordinates<\/summary>/);assert.match(html,/Sequence-local zero-based, end-exclusive \[2, 4\).*original source offset 100/);
 await render({source:{...source,domain:'reference',genome:'hg38',chrom:'chr1',start:2000}});assert.match(text(nodes(globalThis.__humanAnalysisRows).find(node=>node.type==='button')),/Reference hg38 chr1 bases 2003–2004/);assert.equal(JSON.stringify(item),before);
 await render({items:[{...item,coordinateDomain:'transcript',forward:{sequence:'AA'},reverse:{sequence:'TT'},amplicon:{sequence:'AATT'}}]});assert.match(text(nodes(globalThis.__humanAnalysisRows).find(node=>node.type==='summary')),/Spliced transcript bases 3–4/);assert.doesNotMatch(text(globalThis.__humanAnalysisRows),/103–104/);
 }finally{await act(async()=>root.unmount());if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;if(priorTree===undefined)delete globalThis.__humanAnalysisRows;else globalThis.__humanAnalysisRows=priorTree;}
});
