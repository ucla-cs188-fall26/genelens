import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction,reverseComplement} from '../shared/model.js';

const require=createRequire(import.meta.url),url=new URL('../src/InlineSequenceEditor.jsx',import.meta.url);
let source=await readFile(url,'utf8');
const feedbackUrl=new URL('../src/EditFeedback.js',import.meta.url);
let feedbackSource=await readFile(feedbackUrl,'utf8');
feedbackSource=feedbackSource.replace(/^import .* from ['"](.+)['"];$/gm,(line,path)=>line.replace(path,path.startsWith('.')?new URL(path,feedbackUrl).href:pathToFileURL(require.resolve(path)).href)).replaceAll('React.createElement','native');
feedbackSource+='\nfunction native(...args){return globalThis.__selectAllHost.create(...args);}';
const feedbackModule='data:text/javascript;base64,'+Buffer.from(feedbackSource).toString('base64');
source=source.replace(/^import .* from ['"](.+)['"];$/gm,(line,path)=>path.endsWith('ToolDraftStatus.jsx')?'const ToolDraftStatus=()=>null;':line.replace(path,path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href));
source=source.replace(feedbackUrl.href,feedbackModule);
source=source.replace('  const visible = sequence.slice(windowStart, windowStart + 200);','  const visible = sequence.slice(windowStart, windowStart + 200);globalThis.__selectAllHost.nativeWindowStart=windowStart;');
source+='\nfunction native(...args){return globalThis.__selectAllHost.create(...args);}';
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native'});
const {default:Editor}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const content=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(content).join(''):React.isValidElement(value)?content(value.props.children):'';

async function mounted(strand,run,{length=609}={}){
 const names=['IS_REACT_ACT_ENVIRONMENT','localStorage','document','window','__selectAllHost'];
 const previous=new Map(names.map(key=>[key,{exists:Object.hasOwn(globalThis,key),value:globalThis[key]}]));
 const nodes=new Set(),storage=new Map(),calls=[],errors=[];let root;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)};
 globalThis.document=Object.assign(new EventTarget(),{activeElement:null});globalThis.window=new EventTarget();
 function Host({tag,...props}){
  const saved=useRef(null);if(!saved.current)saved.current=Object.assign(new EventTarget(),{tagName:tag.toUpperCase(),isConnected:false,ownerDocument:document,selectionStart:0,selectionEnd:0,value:'',focus(){document.activeElement=this;this.props.onFocus?.({target:this,currentTarget:this});},setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}});
  const node=saved.current;
  useLayoutEffect(()=>{node.props=props;if(props.value!==undefined)node.value=props.value;});
  useLayoutEffect(()=>{node.isConnected=true;nodes.add(node);if(typeof props.ref==='function')props.ref(node);else if(props.ref)props.ref.current=node;return()=>{node.isConnected=false;nodes.delete(node);if(typeof props.ref==='function')props.ref(null);else if(props.ref?.current===node)props.ref.current=null;};},[props.ref]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 globalThis.__selectAllHost={create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children)};
 const dna=('AACGT'.repeat(Math.ceil(length/5))).slice(0,length),load={id:'load',type:'load',payload:{genome:'custom',chrom:'editor-synthetic',start:0,sequence:dna,source:'SIMULATED'}},state=applyAction(initialState(),load);
 let props={state,strand,range:{start:Math.min(250,length),end:Math.min(250,length)},recoveryKey:`select-all-${strand}`,userId:'select-all-actor',isLive:true,onRange(){},onEdit:async(payload,options)=>{calls.push({payload,options});return {};},onError:error=>errors.push(error)};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Editor,props)));};
 const input=()=>[...nodes].find(node=>node.props['aria-label']==='Edit DNA bases directly');
 const summary=()=>[...nodes].map(node=>content(node.props.children)).join(' ');
 const event=(extra={})=>({target:input(),currentTarget:input(),nativeEvent:{},defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},...extra});
 try{
  root=createRoot({width:20,height:20});await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  await act(async()=>input().focus());
  await run({input,summary,event,render,calls,errors,nodes,dna,state,nativeDisplayOffset:local=>globalThis.__selectAllHost.nativeWindowStart+local,async unmount(){await act(async()=>root.unmount());root=null;},get props(){return props;}});
 }finally{
  if(root)await act(async()=>root.unmount());
  for(const [key,value]of previous){if(value.exists)globalThis[key]=value.value;else delete globalThis[key];}
 }
}

for(const strand of ['+','-'])test(`${strand}: actual node beforeinput anchors word deletion in repeated DNA without a synthetic React beforeInput`,()=>mounted(strand,async f=>{
 const node=f.input(),original=node.value;
 const start=f.nativeDisplayOffset(15),end=f.nativeDisplayOffset(20);node.setSelectionRange(end,end);
 const native=new Event('beforeinput');Object.defineProperty(native,'inputType',{value:'deleteWordBackward'});
 node.dispatchEvent(native);
 node.value=original.slice(0,start)+original.slice(end);node.setSelectionRange(start,start);
 await act(async()=>{node.props.onChange(f.event({nativeEvent:{inputType:'deleteWordBackward'}}));await new Promise(resolve=>setImmediate(resolve));});
 assert.equal(f.calls.length,1);const expected=strand==='-'?[399,404]:[205,210];
 assert.deepEqual([f.calls[0].payload.start,f.calls[0].payload.end],expected);assert.equal(f.calls[0].payload.sequence,'');assert.deepEqual(f.errors,[]);
}));

for(const strand of ['+','-'])test(`${strand}: Select All declares609 intended bases in full native value and copies displayed orientation`,()=>mounted(strand,async f=>{
 assert.equal(f.input().value.length,609);
 const select=f.event({key:'a',metaKey:true});await act(async()=>f.input().props.onKeyDown(select));
 assert.equal(select.defaultPrevented,true,'explicit whole-sequence scope retains review policy independent of native value length');
 assert.match(f.summary(),/609 bases selected/i);assert.match(f.summary(),/whole.*sequence/i);
 assert.equal(f.input().value.length,609,'full native editing context does not imply reviewed mutation');
 const copied=[],copy=f.event({clipboardData:{setData:(format,value)=>copied.push({format,value})}});
 await act(async()=>f.input().props.onCopy(copy));
 assert.equal(copy.defaultPrevented,true);assert.deepEqual(copied,[{format:'text/plain',value:strand==='-'?reverseComplement(f.dna):f.dna}]);
 assert.equal(f.calls.length,0);assert.deepEqual(f.errors,[]);
}));

for(const strand of ['+','-'])test(`${strand}: off-window replacement and cut require actual existing bulk Apply`,()=>mounted(strand,async f=>{
 const select=async()=>act(async()=>f.input().props.onKeyDown(f.event({key:'a',ctrlKey:true})));
 await select();await f.render({range:{start:0,end:609}});
 assert.match(f.summary(),/609 bases selected/i,'selection echo does not shrink logical scope');
 const cutValues=[];await act(async()=>f.input().props.onCut(f.event({clipboardData:{setData:(_,value)=>cutValues.push(value)}})));
 assert.deepEqual(cutValues,[strand==='-'?reverseComplement(f.dna):f.dna]);assert.equal(f.calls.length,0);
 assert.equal([...f.nodes].find(node=>node.props['aria-label']==='Reviewed replacement DNA').value,'');
 await act(async()=>[...f.nodes].find(node=>node.tagName==='BUTTON'&&content(node.props.children)==='Cancel').props.onClick());
 await select();
 const paste=f.event({clipboardData:{getData:()=> 'AC'}});await act(async()=>f.input().props.onPaste(paste));
 assert.equal(f.calls.length,0);assert.equal(f.input().value.length,609);
 const apply=[...f.nodes].find(node=>node.tagName==='BUTTON'&&content(node.props.children)==='Apply bulk edit');assert.ok(apply);assert.equal(apply.props.disabled,false);
 await act(async()=>{apply.props.onClick();await new Promise(resolve=>setImmediate(resolve));});
 assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0].payload.start,0);assert.equal(f.calls[0].payload.end,609);assert.equal(f.calls[0].payload.sequence,strand==='-'?'GT':'AC');
}));

test('retired owner handlers cannot select/copy a replacement context and pointer/arrows/Escape retire logical selection',()=>mounted('+',async f=>{
 const key=f.input().props.onKeyDown,copy=f.input().props.onCopy;
 await act(async()=>key(f.event({key:'a',metaKey:true})));
 await f.render({recoveryKey:'different-owner'});await act(async()=>f.input().props.onKeyDown(f.event({key:'a',metaKey:true})));
 const values=[],event=f.event({clipboardData:{setData:(_,value)=>values.push(value)}});await act(async()=>copy(event));assert.deepEqual(values,[]);
 const oldSelect=f.event({key:'a',metaKey:true});await act(async()=>key(oldSelect));assert.equal(oldSelect.defaultPrevented,false);
 for(const retirement of ['pointer','ArrowRight','Escape']){
  await act(async()=>f.input().props.onKeyDown(f.event({key:'a',metaKey:true})));
  await act(async()=>retirement==='pointer'?f.input().props.onPointerDown():f.input().props.onKeyDown(f.event({key:retirement})));
  const copyEvent=f.event({clipboardData:{setData:(_,value)=>values.push(value)}});await act(async()=>f.input().props.onCopy(copyEvent));assert.equal(copyEvent.defaultPrevented,false,retirement);
 }
 assert.equal(f.calls.length,0);
}));

test('read-only full copy is recorded scope and failed clipboard never cuts DNA',()=>mounted('-',async f=>{
 await f.render({readOnly:true});await act(async()=>f.input().props.onKeyDown(f.event({key:'a',metaKey:true})));
 assert.match(f.summary(),/whole recorded sequence/i);
 const values=[];await act(async()=>f.input().props.onCut(f.event({clipboardData:{setData:(_,value)=>values.push(value)}})));
 assert.deepEqual(values,[reverseComplement(f.dna)]);assert.equal(f.calls.length,0);
 await f.render({readOnly:false});await act(async()=>f.input().props.onKeyDown(f.event({key:'a',metaKey:true})));
 await act(async()=>f.input().props.onCut(f.event({clipboardData:{setData(){throw Error('clipboard denied');}}})));
 assert.equal(f.calls.length,0);assert.match(f.errors.at(-1),/copy failed/i);assert.ok(!f.summary().includes('Apply bulk edit'));
}));

test('short fully-visible Select All retains ordinary immediate edit behavior',()=>mounted('+',async f=>{
 await act(async()=>f.input().props.onKeyDown(f.event({key:'a',ctrlKey:true})));
 await f.render({range:{start:0,end:40}});assert.match(f.summary(),/40 bases selected/i);
 await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'A'}}));await new Promise(resolve=>setImmediate(resolve));});
 assert.equal(f.calls.length,1);assert.deepEqual([f.calls[0].payload.start,f.calls[0].payload.end,f.calls[0].payload.sequence],[0,40,'A']);
 assert.ok(!f.summary().includes('Apply bulk edit'));
},{length:40}));

test('composition and system modifier variants retain native scope and do not claim whole copy',()=>mounted('+',async f=>{
 for(const extra of [{nativeEvent:{isComposing:true}},{keyCode:229},{altKey:true},{shiftKey:true}]){
  const key=f.event({key:'a',metaKey:true,...extra});await act(async()=>f.input().props.onKeyDown(key));assert.equal(key.defaultPrevented,false);
  const copy=f.event({clipboardData:{setData(){throw Error('unexpected whole copy');}}});await act(async()=>f.input().props.onCopy(copy));assert.equal(copy.defaultPrevented,false);
 }
 assert.equal(f.calls.length,0);
}));

test('source/revision/orientation and unmount retire literal whole-selection callbacks',()=>mounted('+',async f=>{
 for(const patch of [{state:{...f.state,source:'SIMULATED-second'}},{state:{...f.state,sequenceRevision:{...f.state.sequenceRevision,id:'new-revision'}}},{strand:'-'}]){
  await act(async()=>f.input().props.onKeyDown(f.event({key:'a',ctrlKey:true})));
  const oldCopy=f.input().props.onCopy,oldKey=f.input().props.onKeyDown;
  await f.render(patch);await act(async()=>f.input().props.onKeyDown(f.event({key:'a',ctrlKey:true})));
  const copied=[];await act(async()=>oldCopy(f.event({clipboardData:{setData:(_,value)=>copied.push(value)}})));assert.deepEqual(copied,[]);
  const key=f.event({key:'a',ctrlKey:true});await act(async()=>oldKey(key));assert.equal(key.defaultPrevented,false);
 }
 const node=f.input(),oldCopy=node.props.onCopy,oldKey=node.props.onKeyDown;await f.unmount();
 const event={target:node,currentTarget:node,key:'a',ctrlKey:true,nativeEvent:{},preventDefault(){},stopPropagation(){},clipboardData:{setData(){throw Error('unmounted copy');}}};
 await act(async()=>{oldCopy(event);oldKey(event);});assert.equal(f.calls.length,0);
}));
