import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React from 'react';
import {transform} from 'esbuild';

test('actual atlas hover producer and tooltip label hovered B coordinates while selected chromosome remains A',async()=>{
 const source=await readFile(new URL('../src/SceneChromosomeRenderers.jsx',import.meta.url),'utf8'),scope=source.indexOf('export function Chromosomes('),marker='onPointerOver={',start=source.indexOf(marker,scope),end=source.indexOf('            onPointerOut=',start);assert.ok(scope>=0&&start>scope&&end>start);
 const expression=source.slice(start+marker.length,end).trim();assert.ok(expression.endsWith('}'));let feature,stopped=false;const state={genome:'hg38',chrom:'chr1'},c={name:'chr2',size:2000};
 Function('state','c','origin','onHover',`return (${expression.slice(0,-1)});`)(state,c,0,value=>{feature=value;})({stopPropagation(){stopped=true;}});assert.equal(stopped,true);assert.equal(state.chrom,'chr1');assert.deepEqual([feature.genome,feature.chrom,feature.start,feature.end],['hg38','chr2',0,2000]);
 // Presentation-only hook substitution: execute actual tooltip JSX, no DOM/native
 // placement claim. Existing popup tests own real placement behavior.
 const tooltip=await readFile(new URL('../src/SceneTooltip.jsx',import.meta.url),'utf8'),body=tooltip.replace(/^import .*;\r?\n/gm,'').replace('export default function SceneTooltip','function SceneTooltip'),{code}=await transform(body,{loader:'jsx',format:'esm'});
 const Component=Function('React','useRef','useLayoutEffect','useAutomaticDOMGate','AUTOMATIC_PRESENTATION_GATE',code+'\nreturn SceneTooltip;')(React,()=>({current:null}),()=>{},()=>()=>{},Symbol());
 const tree=Component({feature,chrom:state.chrom,sceneRef:{current:null},pointerRef:{current:null}}),text=node=>node==null?'':typeof node==='object'?React.Children.toArray(node.props?.children).map(text).join(''):String(node),label=text(tree);
 assert.ok(label.includes('chr2:1'),label);assert.ok(label.includes((2000).toLocaleString()),label);assert.equal(label.includes('chr1:'),false);assert.ok(label.includes('hg38'),label);
});
