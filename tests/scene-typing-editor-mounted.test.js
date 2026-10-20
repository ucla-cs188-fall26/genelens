import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {createSceneTypingHandoff} from '../src/scene-typing-handoff.js';
const require=createRequire(import.meta.url);let source=(await readFile(new URL('../src/InlineSequenceEditor.jsx',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
const keyStart=source.indexOf('onKeyDown={event => {'),keyEnd=source.indexOf('\n      }}\n      onChange={edit}',keyStart),keyHandler=source.slice(keyStart+'onKeyDown={'.length,keyEnd)+'\n      }',render=source.indexOf('  return endPhaseRender(phaseRender,<section');
assert.ok(render>0&&render<keyStart&&keyEnd>keyStart);
source=source.slice(0,render)+` inspection={edit,commit,keyDown:(${keyHandler}),visible,windowStart,sequence,bulk,failed,drain:()=>queue.current};return null;\n}\nexport let inspection;`;
source='let node;export function setNode(value){node=value;}\n'+source.replace('  const visible = sequence.slice(windowStart, windowStart + 200);','  const visible = sequence.slice(windowStart, windowStart + 200);input.current=node;if(node)node.value=visible;');
source=source.replace(/^import .* from ['"](.+)['"];$/gm,(line,spec)=>spec.endsWith('ToolDraftStatus.jsx')?'const ToolDraftStatus=()=>null;':line.replace(spec,spec.startsWith('.')?new URL('../src/'+spec,import.meta.url).href:pathToFileURL(require.resolve(spec)).href));
const {code}=await transform(source,{loader:'jsx',format:'esm'}),editor=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
async function mounted(run,{strand='+',length=40,range={start:4,end:4},blocked=false}={}){
 const original=Object.fromEntries(['localStorage','document','window','IS_REACT_ACT_ENVIRONMENT'].map(key=>[key,{exists:Object.hasOwn(globalThis,key),value:globalThis[key]}])),storage=new Map();
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)};globalThis.document={activeElement:null};globalThis.window=new EventTarget();
 const load={id:'load',type:'load',payload:{genome:'custom',chrom:'A',start:100,sequence:'ACGT'.repeat(Math.ceil(length/4)).slice(0,length),source:'SIMULATED'}},state=applyAction(initialState(),load),work={id:'typing-w',state,revision:1,events:[load]},calls=[],errors=[],canvas={width:20,height:20},root=createRoot(canvas),node=new EventTarget();
 Object.assign(node,{selectionStart:0,selectionEnd:0,isConnected:true,ownerDocument:globalThis.document,value:'',focus(){document.activeElement=node;},setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}});editor.setNode(node);
 let request=null,live=true,props={state,range,strand,focusToken:0,focusEnabled:true,recoveryKey:work.id,userId:'u',isLive:true,compact:true,readOnly:false,onRange:value=>{props={...props,range:value};},onEdit:async(payload,options)=>{assert.equal(options.expectedSequence,work.state.sequence);calls.push({payload,options});const event={id:options.operationId,type:'edit',payload};work.state=applyAction(work.state,event);work.events.push(event);work.revision++;props={...props,state:work.state,acknowledgedEvents:work.events,acknowledgedRevision:work.revision};root.render(React.createElement(editor.default,props));return event;},onError:message=>errors.push(message)};
 if(blocked)storage.set(`biolens:draft:${work.id}:custom:A:100:${strand}`,'unrecognized retained draft');
 const controller=createSceneTypingHandoff(value=>{request=value;});
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(editor.default,props)));};
 const offer=(text='C',surface='lens')=>{const viewport={},event={key:text,target:viewport,currentTarget:viewport,preventDefault(){},stopPropagation(){}};controller.offer(event,{work,userId:'u',range,strand,surface,isCurrent:()=>live});return request;};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  await run({work,state,calls,errors,node,storage,offer,render,get request(){return request;},get current(){return editor.inspection;},retire(){live=false;},async drain(){await act(async()=>{await editor.inspection.drain();});},async type(character){const {visible}=editor.inspection,start=node.selectionStart,end=node.selectionEnd,event={key:character,target:node,nativeEvent:{},preventDefault(){},stopPropagation(){}};await act(async()=>{editor.inspection.keyDown(event);node.value=visible.slice(0,start)+character+visible.slice(end);node.selectionStart=start+character.length;node.selectionEnd=node.selectionStart;editor.inspection.edit({target:node,nativeEvent:{}});});}});
 }finally{await act(async()=>root.unmount());editor.setNode(null);for(const [key,item] of Object.entries(original)){if(item.exists)globalThis[key]=item.value;else delete globalThis[key];}}
}
test('mounted handoff uses the existing retained transaction once, preserves caret and accepts immediate next native character on either strand',async()=>{
 for(const strand of ['+','-'])await mounted(async f=>{
  const request=f.offer('C');await f.render({sceneTypingRequest:request,focusToken:1});await f.drain();assert.equal(f.request.status,'queued');assert.equal(f.calls.length,1);assert.equal(document.activeElement,f.node);assert.equal(f.calls[0].payload.start,4);assert.equal(f.calls[0].payload.end,4);assert.equal(f.calls[0].payload.sequence,strand==='-'?'G':'C');
  await f.render({sceneTypingRequest:null});await f.type('G');await f.drain();assert.equal(f.calls.length,2);assert.equal(f.calls[1].payload.start,strand==='-'?4:5);assert.equal(f.calls[1].payload.end,strand==='-'?4:5);assert.equal(f.calls[1].payload.sequence,strand==='-'?'C':'G');assert.equal(f.calls[0].payload.transactionId,f.calls[1].payload.transactionId);assert.deepEqual(f.errors,[]);
 },{strand});
});
test('mounted handoff replaces the full declared interval and routes clipped long targets into the existing bulk preview',async()=>{
 await mounted(async f=>{await f.render({sceneTypingRequest:f.offer('N')});await f.drain();assert.equal(f.calls.length,1);assert.deepEqual([f.calls[0].payload.start,f.calls[0].payload.end,f.calls[0].payload.sequence],[4,8,'N']);},{range:{start:4,end:8}});
 await mounted(async f=>{await f.render({sceneTypingRequest:f.offer('C')});assert.equal(f.request.status,'preview');assert.equal(f.calls.length,0);assert.deepEqual(f.current.bulk.canonicalRange,{start:10,end:410});assert.equal(f.current.bulk.payload.sequence,'C');assert.equal(f.current.sequence,f.state.sequence);},{length:500,range:{start:10,end:410}});
});

test('handoff waits for its new text window before positioning the next native character',()=>mounted(async f=>{
 await f.render({viewport:{center:350}});
 assert.ok(f.current.windowStart>8,'the camera-followed window must initially exclude the target');
 await f.render({sceneTypingRequest:f.offer('N')});
 await f.drain();
 assert.equal(f.current.windowStart,0);
 assert.equal(f.node.selectionStart,5);
 assert.equal(f.node.selectionEnd,5);
 await f.render({sceneTypingRequest:null});
 await f.type('C');await f.drain();
 assert.deepEqual(f.calls.map(({payload})=>[payload.start,payload.end,payload.sequence]),[[4,8,'N'],[5,5,'C']]);
},{length:500,range:{start:4,end:8}}));
test('hidden editors cannot claim or focus, and the sole visible editor claims a buffered request only once',()=>mounted(async f=>{
 f.offer('C');f.offer('G');await f.render({focusEnabled:false,sceneTypingRequest:f.request,focusToken:1});assert.equal(f.calls.length,0);assert.equal(document.activeElement,null);assert.equal(f.request.status,'pending');
 await f.render({focusEnabled:true});await f.drain();assert.equal(f.calls.length,1);assert.equal(f.calls[0].payload.sequence,'CG');assert.equal(f.request.status,'queued');await f.render({sceneTypingRequest:f.request});await f.drain();assert.equal(f.calls.length,1);
}));
test('context loss and existing recovery refusal preserve the original handoff text without any alternate DNA write',async()=>{
 await mounted(async f=>{const request=f.offer('R');f.retire();await f.render({sceneTypingRequest:request});assert.equal(f.request.status,'refused');assert.equal(f.request.text,'R');assert.equal(f.calls.length,0);});
 await mounted(async f=>{await f.render({sceneTypingRequest:f.offer('C')});assert.equal(f.request.status,'refused');assert.equal(f.request.text,'C');assert.equal(f.calls.length,0);assert.ok([...f.storage.values()].includes('unrecognized retained draft'));},{blocked:true});
 await mounted(async f=>{await f.render({sceneTypingRequest:f.offer('C'),onRange:()=>{throw Error('SIMULATED range callback failure');}});assert.equal(f.request.status,'refused');assert.equal(f.request.text,'C');assert.equal(f.calls.length,0);assert.ok(f.current.failed);assert.ok(f.errors.some(message=>String(message).includes('SIMULATED range callback failure')));await f.render({sceneTypingRequest:f.request});assert.equal(f.calls.length,0,'A refused/claimed exception never automatically retries');});
 await mounted(async f=>{const key='biolens:draft:typing-w:custom:A:100:+';f.storage.set(key,'newer foreign recovery snapshot');await f.render({sceneTypingRequest:f.offer('C')});assert.equal(f.request.status,'refused');assert.equal(f.request.text,'C');assert.equal(f.calls.length,0);assert.equal(f.storage.get(key),'newer foreign recovery snapshot');assert.ok(f.current.failed,'Existing editor keeps its failed in-memory proposal as well as the visible handoff text');});
});
