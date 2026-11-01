import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText,openExactPrecision} from './helpers/mounted-workspace-chrome.js';
const state={genome:'custom',chrom:'SIMULATED-parser',start:0,sequence:'ACGTACGT',selection:null};
const key='__exactIntervalParserProbe';
const field=env=>env.nativeNodes().find(node=>node.props['aria-label']==='Disjoint selection intervals');
const button=env=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)==='Select disjoint intervals');
async function fixture(run){
 const calls=[],selected=[],previous=globalThis[key];globalThis[key]=calls;
 try{return await mountedChrome('ExactTools',{state,range:{start:0,end:2},strand:'+',mode:'select',selectionScope:{},onRange(){},onSelectIntervals:value=>selected.push(value),onPin(){},onAnnotation(){},onClose(){},onError:error=>{throw error;}},value=>run({...value,calls,selected}),{componentExport:'ExactTools',sourceTransform:(source,url)=>url.pathname.endsWith('/ExactTools.jsx')?source.replace('import { parseIntervalSelection }','import { parseIntervalSelection as actualParseIntervalSelection }')+`\nfunction parseIntervalSelection(text,length){const observation={text,length,threw:false};globalThis[${JSON.stringify(key)}].push(observation);try{return actualParseIntervalSelection(text,length);}catch(error){observation.threw=true;throw error;}}`:source});}
 finally{if(previous===undefined)delete globalThis[key];else globalThis[key]=previous;}
}
test('actual unchanged ExactTools rerenders do not repeat interval parsing or empty-input exceptions',()=>fixture(async f=>{
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].threw,true);const before=f.env.output;
 for(let center=10;center<13;center++)await f.render({state:{...state,view:{center,span:72}}});
 assert.notEqual(f.env.output,before,'actual component rerendered; this is not a skipped render');
 assert.equal(f.calls.length,1,'same interval text and sequence length must not reparse/throw on viewport commits');
 await openExactPrecision(f.env);assert.equal(f.calls.length,1,'opening existing precision controls does not change parser inputs');
}));
test('actual interval text and sequence-length changes retain original parsing and errors',()=>fixture(async f=>{
 await openExactPrecision(f.env);await act(async()=>field(f.env).props.onChange({target:{value:'1-2, 4'}}));assert.deepEqual(f.calls.at(-1),{text:'1-2, 4',length:8,threw:false});await act(async()=>button(f.env).props.onClick());assert.deepEqual(f.selected,[[{start:0,end:2},{start:3,end:4}]]);
 await act(async()=>field(f.env).props.onChange({target:{value:'9'}}));assert.equal(button(f.env).props.disabled,true);assert.equal(f.calls.at(-1).threw,true);const shortError=f.env.nativeNodes().filter(node=>node.tag==='output').map(chromeText).join(' ');assert.match(shortError,/Intervals must use bases/);
 await f.render({state:{...state,sequence:'ACGTACGTACGT'}});assert.deepEqual(f.calls.at(-1),{text:'9',length:12,threw:false});assert.equal(button(f.env).props.disabled,false);await act(async()=>button(f.env).props.onClick());assert.deepEqual(f.selected.at(-1),[{start:8,end:9}]);
}));
test('memoized interval positions never authorize a retained handler after same-length source replacement',()=>fixture(async f=>{
 await openExactPrecision(f.env);await act(async()=>field(f.env).props.onChange({target:{value:'2-3'}}));const old=button(f.env).props.onClick,before=f.calls.length;
 await f.render({state:{...state,chrom:'SIMULATED-other',sequence:'TTTTTTTT',sequenceRevision:{id:'new-source'}},selectionScope:{}});assert.equal(f.calls.length,before,'pure position parse does not depend on source identity');await act(async()=>old());assert.equal(f.selected.length,0,'original current source guard still denies the old callback');await act(async()=>button(f.env).props.onClick());assert.deepEqual(f.selected,[[{start:1,end:3}]]);
}));
