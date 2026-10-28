import test from 'node:test';
import assert from 'node:assert/strict';
import React,{useRef,useLayoutEffect} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {revealGenomeSearchOption} from '../src/genome-search-reveal.js';

function searchHost({withViewport=false}={}){
 const nodes=new Set();let list;
 const listeners=new Map(),view={innerWidth:320,innerHeight:240,addEventListener(type,callback){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(callback);},removeEventListener(type,callback){listeners.get(type)?.delete(callback);},emit(type){for(const callback of [...listeners.get(type)||[]])callback({target:view});}};
 function Host({tag,ref:forwarded,...props}){
  const slot=useRef(null);if(!slot.current)slot.current={tag,isConnected:false};const node=slot.current;node.props=props;
  if(withViewport){node.ownerDocument={defaultView:view};if(tag==='form')node.getBoundingClientRect=()=>({left:8,right:312,top:20,bottom:52});}
  if(props.role==='listbox'){list=node;node.scrollTop??=0;node.clientHeight=Math.min(160,props.style?.maxHeight??160);node.scrollHeight=640;node.offsetHeight=node.clientHeight+2;node.clientTop=1;node.getBoundingClientRect=()=>({top:20});node.contains=child=>nodes.has(child)&&child.props.role==='option';}
  if(props.role==='option')node.getBoundingClientRect=()=>{const index=Number(node.props.id.split('-').at(-1)),top=21+index*80-list.scrollTop;return {top,bottom:top+80};};
  useLayoutEffect(()=>{node.isConnected=true;nodes.add(node);return()=>{node.isConnected=false;nodes.delete(node);};},[]);
  useLayoutEffect(()=>{if(typeof forwarded==='function'){const cleanup=forwarded(node);return typeof cleanup==='function'?cleanup:()=>forwarded(null);}if(forwarded){forwarded.current=node;return()=>{if(forwarded.current===node)forwarded.current=null;};}},[forwarded]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 return {create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children),get nodes(){return [...nodes];},snapshot:()=>({children:[...nodes].map(node=>({type:node.tag,props:node.props,children:[]}))})};
}
const matches=Array.from({length:8},(_,index)=>({name:'source-'+index,chrom:'chr1',start:index*10,end:index*10+5,description:'declared source row',source:'SIMULATED'}));
test('actual current active suggestion reveals inside its list without changing query, focus or navigation',()=>mountedChrome('GenomeSearch',{matches,suggestionIndex:-1,value:'source',decode:value=>value,onNavigate(){throw Error('Reveal must not navigate');}},async({env,render})=>{
 const list=env.nativeNodes().find(node=>node.props.role==='listbox'),input=env.nativeNodes().find(node=>node.tag==='input');assert.equal(list.scrollTop,0);
 await render({suggestionIndex:7});assert.equal(list.scrollTop,480);assert.equal(input.props.value,'source');assert.equal(input.props['aria-activedescendant'],'genome-suggestion-7');
 await render({suggestionIndex:0});assert.equal(list.scrollTop,0);
 await render({suggestionIndex:1});assert.equal(list.scrollTop,0,'already visible active row does not move the list');
 await render({matches:matches.slice(0,1),suggestionIndex:7});assert.equal(input.props['aria-activedescendant'],undefined,'retired result cannot retain a missing active descendant');assert.equal(list.scrollTop,0);
 await render({matches:[],suggestionIndex:-1});assert.equal(env.nativeNodes().some(node=>node.props.role==='listbox'),false);
},{hostFactory:searchHost}));
test('list reveal ignores detached, unrelated and unavailable hosts and never invokes outer scrolling',()=>{
 const list={isConnected:true,clientHeight:160,scrollTop:0,contains:()=>false,getBoundingClientRect:()=>({top:20}),scrollIntoView(){throw Error('Outer scroll forbidden');}},option={isConnected:true,getBoundingClientRect:()=>({top:1000,bottom:1080})};
 assert.equal(revealGenomeSearchOption(list,option),false);assert.equal(list.scrollTop,0);list.contains=()=>true;option.isConnected=false;assert.equal(revealGenomeSearchOption(list,option),false);option.isConnected=true;list.clientHeight=0;assert.equal(revealGenomeSearchOption(list,option),false);
});
test('actual measured popup resize re-reveals its current active row without dispatching navigation',()=>mountedChrome('GenomeSearch',{matches,suggestionIndex:7,value:'source',decode:value=>value,onNavigate(){throw Error('Resize must not navigate');}},async({env})=>{
 const list=env.nativeNodes().find(node=>node.props.role==='listbox'),view=list.ownerDocument.defaultView;assert.equal(list.scrollTop,480);assert.equal(list.clientHeight,160);
 const {act}=await import('react');view.innerHeight=200;await act(async()=>view.emit('resize'));assert.equal(list.clientHeight,136);assert.equal(list.scrollTop,504,'current row remains visible after the list gets shorter');
 const input=env.nativeNodes().find(node=>node.tag==='input');assert.equal(input.props.value,'source');assert.equal(input.props['aria-activedescendant'],'genome-suggestion-7');
},{hostFactory:()=>searchHost({withViewport:true})}));
