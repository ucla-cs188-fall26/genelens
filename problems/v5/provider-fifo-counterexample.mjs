// Read-only actual-source scheduling probe. No HTTP/provider calls, browser,
// source rewriting, shortened deadlines or acceptance claim.
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {parse}=createRequire(import.meta.url)('@babel/parser');
const source=await readFile(new URL('../../server/genome.js',import.meta.url),'utf8');
const ast=parse(source,{sourceType:'module'});
const declaration=ast.program.body.find(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name==='queue'));
const implementation=ast.program.body.find(node=>node.type==='FunctionDeclaration'&&node.id.name==='pacedStart');
assert.ok(declaration&&implementation,'This probe requires the original actual FIFO implementation.');
let now=100000;const timers=[],starts=[];
const schedule=(callback,delay)=>{timers.push({callback,at:now+delay});};
const pacedStart=Function('Date','setTimeout',source.slice(declaration.start,declaration.end)+'\n'+source.slice(implementation.start,implementation.end)+'\nreturn pacedStart;')({now:()=>now},schedule);
const pending=[];
for(let index=0;index<20;index++)pending.push(pacedStart({accountId:'A',purpose:'background-evidence'}).then(()=>starts.push({kind:'background',index,at:now})));
pending.push(pacedStart({accountId:'A',purpose:'visible-sequence'}).then(()=>starts.push({kind:'visible',at:now})));
for(let turn=0;turn<100&&starts.length<21;turn++){
 await new Promise(resolve=>setImmediate(resolve));
 const timer=timers.shift();if(timer){now=Math.max(now,timer.at);timer.callback();}
}
assert.equal(starts.length,21,'Controlled source probe must settle every original start.');
await Promise.all(pending);
console.log(JSON.stringify({schema:'biolens-provider-fifo-counterexample/1',source:'actual pacedStart declaration and captured FIFO globals',controlledClock:true,network:false,acceptance:false,backgroundQueued:20,first:starts[0],visiblePosition:starts.findIndex(item=>item.kind==='visible')+1,startSpacing:starts.slice(1).map((item,index)=>item.at-starts[index].at)}));
assert.equal(starts[0].kind,'visible','Required visible DNA must receive the next eligible provider slot, not wait behind20 background jobs.');
