import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parse} from '@babel/parser';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {matchingChromosomeMetadata} from '../shared/chromosome-metadata.js';
import {useEvidenceTracks} from '../src/useEvidenceTracks.js';
import {evidenceWireResponse} from './helpers/evidence-wire-response.js';
const source=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),declarations=new Map();
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id.type==='Identifier')declarations.set(node.id.name,node.init);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}
walk(ast);
function originalAppLocation(state,raw,assembly){const chromosomes=matchingChromosomeMetadata(state,raw,assembly),call=declarations.get('evidence');assert.equal(call.callee.name,'useEvidenceTracks');const arg=call.arguments[1];if(arg.type==='Identifier'&&arg.name==='state')return state;const expression=arg.type==='Identifier'?declarations.get(arg.name):arg;return new Function('state','chromosomes','useMemo',`return (${source.slice(expression.start,expression.end)});`)(state,chromosomes,fn=>fn());}
const size=135086622,state={genome:'hg38',chrom:'chr11',start:0,sequence:'C'.repeat(120),tracks:[],trackIntents:[{id:'genes',catalogId:'genes',sourceTrack:'genes',source:'UCSC',assembly:'hg38',kind:'genes'}],overlays:{}};

test('actual App location passes exact matching chromosome limit to the original mounted evidence hook',async()=>{
 const location=originalAppLocation(state,[{name:'chr11',size}],'hg38'),requests=[],previous=globalThis.fetch,previousAct=globalThis.IS_REACT_ACT_ENVIRONMENT,canvas={width:20,height:20},root=createRoot(canvas);let current;
 function Harness(){current=useEvidenceTracks(state,location,{center:size/2,span:size},true,'workspace');return null;}
 try{globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.fetch=async raw=>{const url=new URL(raw,'http://fixture');requests.push(url);return evidenceWireResponse(url,{id:'genes',status:'empty',features:[],completeness:{complete:true}},{sourceTrack:'genes'});};await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));await act(async()=>{await new Promise(resolve=>setTimeout(resolve,160));});assert.ok(requests.length>0);assert.ok(requests.every(url=>Number(url.searchParams.get('start'))<size&&Number(url.searchParams.get('end'))<=size),'original progressive track requests must not exceed genuine chromosome size');assert.ok(requests.some(url=>Number(url.searchParams.get('end'))===size),'tail coverage retains exact chromosome end');assert.ok(current.tracks.length>0);}
 finally{await act(async()=>root.unmount());globalThis.fetch=previous;if(previousAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previousAct;}
});

test('App bounds do not borrow same-name chromosome size from another assembly or a raw state size',()=>{
 const forged={...state,size:777};for(const [raw,assembly] of [[[{name:'chr11',size}],'hg19'],[[{name:'chr1',size}],'hg38'],[[{name:'chr11',size:-1}],'hg38']])assert.equal(originalAppLocation(forged,raw,assembly).size,undefined);
});
