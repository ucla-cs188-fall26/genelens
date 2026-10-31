import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Execute the actual App-local callbacks with controlled dependencies. This
// proves command ordering, not a native UI or real provider interaction.
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const streamSource=app.match(/async function openStream\(\) \{[\s\S]*?\n  \}/)?.[0];
const annotationSource=app.match(/const submitPreparedAnnotation=(.*);\r?\n/)?.[1];
assert.ok(streamSource);assert.ok(annotationSource);

function streamCommand(overrides={}){
  // This callback fixture exercises the original legacy stream path. Genuine
  // owned publication/retirement is covered by the mounted Main/native cases.
  const calls=[],scope={referencePublication:{source:null},canOpenStream:true,navigationPreview:null,historyIndex:null,
    stream:{genome:'hg38',chrom:'chr11',start:10,end:50},shownView:{span:72},
    stopFollowing:()=>calls.push('stop'),loadRegion:async(...args)=>calls.push(['load',...args]),
    setStream:value=>calls.push(['stream',value]),fail:message=>calls.push(['error',message]),...overrides};
  return {calls,run:Function(...Object.keys(scope),`return (${streamSource});`)(...Object.values(scope))};
}
test('opening a streamed region relinquishes follow before loading the target',async()=>{
  const {calls,run}=streamCommand();await run();
  assert.deepEqual(calls,['stop',['load','hg38','chr11',10,50,72],['stream',null]]);
});
test('invalid stream commands preserve follow; failed accepted loads report after interruption',async()=>{
  for(const guard of [{canOpenStream:false},{navigationPreview:{}},{historyIndex:0}]){
    const {calls,run}=streamCommand(guard);await run();assert.deepEqual(calls,[]);
  }
  const {calls,run}=streamCommand({loadRegion:async()=>{throw Error('retained failure');}});await run();
  assert.deepEqual(calls,['stop',['error','retained failure']]);
});
test('direct annotation submission stops follow before dispatch and preserves arguments and return value',async()=>{
  const calls=[],receipt=Promise.resolve({id:'saved'}),args=['annotation',{start:2,end:6},'operation-id',()=>{}];
  const submit=Function('stopFollowing','preparedAnnotationSubmitter',`return (${annotationSource});`)(()=>calls.push('stop'),(...received)=>{calls.push(received);return receipt;});
  assert.equal(submit(...args),receipt);assert.equal(calls[0],'stop');assert.deepEqual(calls[1],args);
  assert.deepEqual(await receipt,{id:'saved'});
});
