import test from 'node:test';
import assert from 'node:assert/strict';
import {createPrimitiveExecutionKeyReader} from '../shared/primitive-execution-key-reader.js';
import {localDependencyKey,localExecutionKey} from '../shared/automatic-analysis.js';

for(const kind of ['object','array'])for(const warm of [false,true])test(`${kind} conditional prototype JSON getter preserves original ${warm?'warm':'cold'} key oracle without probes`,()=>{
 const input={owner:'SIMULATED-owner',domain:'working',state:{sequence:'AC',reference:'AC',genome:'custom',chrom:'SIMULATED',start:0},settings:{}},reader=createPrimitiveExecutionKeyReader();
 if(warm)reader.readExecutionKey(input);
 const prototype=kind==='object'?Object.prototype:Array.prototype,before=Object.getOwnPropertyDescriptor(prototype,'toJSON');let probes=0;
 Object.defineProperty(prototype,'toJSON',{configurable:true,get(){
  if(this===prototype)probes++;
  const matches=kind==='object'?Object.hasOwn(this,'owner')&&Object.hasOwn(this,'domain'):Array.isArray(this)&&this!==prototype&&this.length===2;
  return matches?function(){return {marker:'SIMULATED conditional '+kind+' hook'};}:undefined;
 }});
 try{
  assert.equal(reader.readExecutionKey(input),localExecutionKey(input));
  assert.deepEqual(reader.read(input),{dependencyKey:localDependencyKey(input),executionKey:localExecutionKey(input)});
  assert.equal(probes,0,'fallback selection must inspect descriptors, not invoke prototype getters');
 }finally{if(before)Object.defineProperty(prototype,'toJSON',before);else delete prototype.toJSON;}
});
