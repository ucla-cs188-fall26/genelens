import test from 'node:test';
import assert from 'node:assert/strict';
import {createMotifScanner} from '../shared/motif-scanner.js';
import {createOriginalMotifScanner} from './helpers/motif-scanner-original.js';
const options={motifs:[{id:'profile',profile:[{A:.7,C:.1,G:.1,T:.1},{A:.1,C:.7,G:.1,T:.1}],threshold:-100}],background:{A:.1,C:.2,G:.3,T:.4}};
function drain(iterator){const steps=[];for(let i=0;i<100000;i++){const step=iterator.next();if(step.done)return {value:step.value,steps};steps.push(step.value);}assert.fail('Fixture work bound exceeded');}
test('scanner fork cancellation/completion cannot mutate parent completed state or distribution cache',()=>{
 const parent=createMotifScanner(),oracle=createOriginalMotifScanner(),base='ACGT'.repeat(30);parent.scan(base,options);oracle.scan(base,options);const fork=parent.fork(),held=fork.scanWork('TT'.repeat(100),options,{workQuantum:7});held.next();held.return();assert.deepEqual(parent.scan(base+'A',options),oracle.scan(base+'A',options));
 fork.scan('TT'.repeat(100),options);assert.deepEqual(parent.scan(base+'T',options),oracle.scan(base+'T',options));
});
test('fork inherits completed distributions/incremental baseline without forced cold scoring or public seed',()=>{
 const parent=createMotifScanner(),base='ACGT'.repeat(30);parent.scan(base,options);const fork=parent.fork(),actual=drain(fork.scanWork(base,options,{workQuantum:7}));assert.equal(actual.steps.some(step=>step.phase==='distribution'||step.phase==='tail'),false);assert.equal(actual.value.incremental.mode,'edit-local');assert.ok(actual.value.incremental.reusedWindows>0);
 const independent=createMotifScanner({previous:'forged',distributionCache:new Map()});assert.equal(independent.scan(base,options).incremental.mode,'full','public factory accepts no forged seed authority');
});
