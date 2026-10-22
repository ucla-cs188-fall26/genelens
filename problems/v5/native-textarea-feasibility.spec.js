import {test,expect} from '@playwright/test';
import {buildSync} from 'esbuild';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const built=buildSync({entryPoints:[fileURLToPath(new URL('./native-textarea-feasibility.fixture.js',import.meta.url))],bundle:true,write:false,platform:'browser',format:'iife',define:{'process.env.NODE_ENV':'"production"'}}).outputFiles[0].text;
if(Buffer.byteLength(built)>1024*1024)throw Error('Diagnostic fixture bundle exceeds1MiB');
const hash=value=>createHash('sha256').update(value).digest('hex');

for(const mode of ['bounded','full'])test(`${mode}: trusted native word backward/forward in actual React controlled textarea`,async({page,browserName},testInfo)=>{
 const errors=[],network=[];let overflow=false;
 page.on('pageerror',error=>{if(errors.length<32)errors.push(error.message.slice(0,2000));else overflow=true;});
 await page.route('**/*',route=>{if(network.length<32)network.push(route.request().url().slice(0,2000));else overflow=true;return route.abort();});
 await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body><div id="fixture"></div></body></html>');
 await page.addScriptTag({content:built});await page.evaluate(value=>window.mountTextareaDiagnostic(value),mode);
 const input=page.getByRole('textbox',{name:'Synthetic native DNA'}),length=mode==='full'?100000:200;
 await expect(input).toHaveValue('ACGT'.repeat(length/4));
 const samples=[];
 for(const [index,direction,key,position]of [[0,'backward','Control+Backspace','Control+End'],[1,'forward','Control+Delete','Control+Home']]){
  if(index){await page.getByRole('button',{name:'Reset synthetic sequence'}).click();await expect(input).toHaveValue('ACGT'.repeat(length/4));}
  await input.focus();await page.keyboard.press(position);
  const selected=await input.evaluate(node=>({start:node.selectionStart,end:node.selectionEnd,length:node.value.length}));
  expect(selected).toEqual({start:direction==='backward'?length:0,end:direction==='backward'?length:0,length});
  await page.keyboard.press(key);
  await expect.poll(()=>page.evaluate(()=>window.textareaDiagnostic.records.length)).toBe(index+1);
  const observation=await page.evaluate(async sample=>{
   const evidence=window.textareaDiagnostic,record=evidence.records[sample];
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   return {record,commits:evidence.commits.slice(),afterTwoAnimationFrames:performance.now(),dropped:evidence.dropped};
  },index);
  const {before,input:after}=observation.record;
  // Retain this declared sample BEFORE its semantic assertions, including an
  // unexpected native event type. Diagnostic failures must remain inspectable.
  const snapshot={...observation,record:{before:before?{...before,value:undefined,length:before.value.length,valueSHA256:hash(before.value)}:null,input:{...after,value:undefined,length:after.value.length,valueSHA256:hash(after.value)}}};
  const snapshotText=JSON.stringify(snapshot,null,2);expect(Buffer.byteLength(snapshotText)).toBeLessThan(256*1024);
  await testInfo.attach(`native-observation-${index}`,{body:snapshotText,contentType:'application/json'});
  expect(before).not.toBeNull();expect(before.trusted).toBe(true);expect(after.trusted).toBe(true);
  expect(before.type).toBe(direction==='backward'?'deleteWordBackward':'deleteWordForward');expect(after.type).toBe(before.type);
  expect(before.targetRangeCount).toBe(0);expect(before.start).toBe(before.end);
  const removed=before.value.length-after.value.length;expect(removed).toBeGreaterThan(0);
  const start=direction==='backward'?before.start-removed:before.start,end=start+removed;
  expect(after.value).toBe(before.value.slice(0,start)+before.value.slice(end));
  await expect(page.getByRole('status',{name:'Controlled value length'})).toHaveText(String(after.value.length));
  expect(observation.commits.at(-1).length).toBe(after.value.length);
  expect(observation.dropped).toBe(0);
  samples.push({index,direction,key,selected,before:{...before,value:undefined,valueSHA256:hash(before.value),length:before.value.length},input:{...after,value:undefined,valueSHA256:hash(after.value),length:after.value.length},exactObservedDeletion:{start,end,removed},commits:observation.commits,afterTwoAnimationFrames:observation.afterTwoAnimationFrames});
 }
 expect(errors).toEqual([]);expect(network).toEqual([]);expect(overflow).toBe(false);
 const result={schema:'biolens-native-textarea-feasibility/1',diagnosticOnly:true,performanceAcceptance:false,applicationAcceptance:false,browserName,mode,length,fixtureBundleSHA256:hash(built),samples,errors,network,overflow};
 const text=JSON.stringify(result,null,2);expect(Buffer.byteLength(text)).toBeLessThan(256*1024);
 await testInfo.attach('native-textarea-feasibility',{body:text,contentType:'application/json'});
});
