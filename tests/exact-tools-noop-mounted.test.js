import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText,openExactPrecision} from './helpers/mounted-workspace-chrome.js';
const state={genome:'custom',chrom:'SIMULATED-noop',start:0,sequence:'ACGTACGT',selection:null};
const button=env=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)==='Save highlight');
const field=(env,name)=>env.nativeNodes().find(node=>node.props['aria-label']===name);
async function fixture(run,extra={}){
 const saved=[];
 return mountedChrome('ExactTools',{state,range:{start:0,end:2},strand:'+',mode:'highlight',onRange(){},onPin(){},onAnnotation:payload=>saved.push(payload),onClose(){},onError:error=>{throw error;},...extra},async value=>{await openExactPrecision(value.env);return run({...value,saved});},{componentExport:'ExactTools'});
}
for(const [name,value,extra]of [
 ['Selection first base','01',{}],
 ['Selection last base','2.0',{}],
 ['Genomic annotation text','',{}],
 ['Genomic annotation color','#112233',{}]
])test('actual semantic no-op '+name+' keeps Save current without requiring a render',()=>fixture(async f=>{
 const output=f.env.output;
 await act(async()=>field(f.env,name).props.onChange({target:{value}}));
 assert.equal(f.env.output,output,'semantic no-op must not need an owned rerender');
 await act(async()=>button(f.env).props.onClick());
 assert.equal(f.saved.length,1,'the actual committed handler must remain usable');
 assert.deepEqual([f.saved[0].start,f.saved[0].end],[0,2]);
},extra));
test('actual changed-value ABA still retires a literal old Save callback',()=>fixture(async f=>{
 const old=button(f.env).props.onClick;
 await act(async()=>field(f.env,'Selection first base').props.onChange({target:{value:'2'}}));
 await act(async()=>field(f.env,'Selection first base').props.onChange({target:{value:'1'}}));
 await act(async()=>old());assert.equal(f.saved.length,0);
 await act(async()=>button(f.env).props.onClick());assert.equal(f.saved.length,1);
}));
