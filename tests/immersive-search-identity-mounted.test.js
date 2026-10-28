import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {transform} from 'esbuild';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {workspaceLocationContext} from '../shared/workspace-location-context.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser'),source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']});
function visit(node,out=[]){if(!node||typeof node!=='object')return out;if(node.type==='JSXElement'&&node.openingElement.name.name==='header')out.push(node);for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(child=>visit(child,out)):visit(value,out);return out;}
const headers=visit(ast).filter(node=>node.openingElement.attributes.some(item=>item.name?.name==='className'&&source.slice(item.start,item.end).includes('topbar')));assert.equal(headers.length,1);const {code}=await transform('const output='+source.slice(headers[0].start,headers[0].end),{loader:'jsx',jsxFactory:'create',format:'cjs'}),renderHeader=Function('React','create','environment','with(environment){'+code+';return output;}');

// Actual App header JSX and actual GenomeSearch/hooks; other header widgets
// are controlled boundaries. Native-host identity is not browser focus proof.
test('actual App header retains one same Search host through both layout switches and actual IME handlers',async()=>{
 const noop=()=>{},calls=[],environment={legacyMigration:{available:false},layout:'studio',setMenuOpen:noop,workspaceMenubar:null,pendingLayout:null,layoutError:null,requestLayout:noop,state:{genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT'.repeat(40)},shownView:{center:80,span:80},activeStrand:'+',sceneLevel:'sequence',historyIndex:null,chromosomeAssembly:null,chromosomes:[],search:'MYC',matches:[],suggestionIndex:-1,searching:false,searchComposing:false,searchOutcome:null,searchGenome:noop,decode:noop,navigate:noop,searchComposition:{current:false},searchEpoch:{current:0},setSearchComposing:value=>calls.push(['composing',value]),setSearch:value=>calls.push(['query',value]),setMatches:noop,setSearching:noop,setSearchOutcome:noop,setSuggestionIndex:noop,user:{guest:false},peers:[],share:noop,setModal:noop,setAuthMode:noop,workspaceCommands:{},workspaceLocationContext};
 const Boundary=()=>null;
 await mountedChrome('GenomeSearch',{},async({env,render})=>{
  const input=()=>env.nativeNodes().filter(node=>node.tag==='input'&&node.props['aria-label']==='Search genome');assert.equal(input().length,1);const original=input()[0];
  original.props.onCompositionStart();assert.equal(environment.searchComposition.current,true);
  original.props.onCompositionEnd({currentTarget:{value:'TP53'}});assert.equal(environment.searchComposition.current,false);assert.deepEqual(calls,[['composing',true],['composing',false],['query','TP53']]);
  original.localCaret=3;await render({layout:'immersive'});assert.equal(input()[0],original);assert.equal(input()[0].localCaret,3);assert.equal(input()[0].props.value,'MYC');
  await render({layout:'studio'});assert.equal(input()[0],original);assert.equal(input().length,1);
 },{wrap:(GenomeSearch,props,env)=>{const searchRef=React.useRef(null);return renderHeader(React,env.create,{...environment,...props,contextMenuActions:{searchRef},GenomeSearch,WorkspaceLayoutSwitch:Boundary,WorkspaceHeaderActions:Boundary,WorkspaceCommandButton:Boundary,Menu:Boundary,Dna:Boundary});}});
});
