import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';
import {initialState} from '../shared/model.js';
import {useWorkspaceKeyboard} from '../src/use-workspace-keyboard.js';
const require=createRequire(import.meta.url);
let source=(await readFile(new URL('../src/InlineSequenceEditor.jsx',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
const position=source.indexOf('onKeyDown={event => {'),end=source.indexOf('\n      }}\n      onChange={edit}',position),render=source.indexOf('  return endPhaseRender(phaseRender,<section');
assert.ok(position>=0&&end>position&&render>0);
const handler=source.slice(position+'onKeyDown={'.length,end)+'\n      }';
source=source.slice(0,render)+'  inspection={keyDown:('+handler+'),commit,saving,failed};return null;\n}\nexport let inspection;';
source=source.replace(/^import .* from ['"](.+)['"];$/gm,(line,spec)=>spec.endsWith('ToolDraftStatus.jsx')?'const ToolDraftStatus=()=>null;':line.replace(spec,spec.startsWith('.')?new URL('../src/'+spec,import.meta.url).href:pathToFileURL(require.resolve(spec)).href));
const {code}=await transform(source,{loader:'jsx',format:'esm'}),editor=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
async function fixture(run){
 const originals=Object.fromEntries(['localStorage','window','document','IS_REACT_ACT_ENVIRONMENT'].map(key=>[key,{present:Object.hasOwn(globalThis,key),value:globalThis[key]}])),values=new Map(),listeners=new Map();
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
 globalThis.window={addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);}};
 globalThis.document={querySelectorAll:()=>[],querySelector:()=>null};
 const canvas={width:20,height:20},root=createRoot(canvas),calls=[],globalUndos=[],state={...initialState(),genome:'custom',chrom:'original-A',start:1000,sequence:'ACGT',reference:'ACGT'};
 let props={state,range:{start:0,end:1},recoveryKey:'readonly-keyboard',userId:'u',readOnly:true,isLive:true,onUndo:()=>calls.push('undo'),onRedo:()=>calls.push('redo'),onError:()=>{}};
 const ignore=()=>{};function Keyboard(){useWorkspaceKeyboard({work:{id:'A'},user:{id:'u'},state,range:{start:0,end:1},historyIndex:null,readOnlyProject:false,authIdentity:{current:{phase:'verified'}},undo:redo=>globalUndos.push(redo),setContextMenu:ignore,setModal:ignore,setAutomationOpen:ignore,setMenuOpen:ignore,setPropertiesOpen:ignore,setAdvancedEditing:ignore,setLensOpen:ignore,setInteractionMode:ignore,setNoteEditor:ignore,activatePanel:ignore,frameOpenedDNA:ignore,updateView:ignore});return null;}
 const update=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(React.Fragment,null,React.createElement(editor.default,props),React.createElement(Keyboard))));};
 async function press(key,modifiers={}){const target={selectionStart:0,selectionEnd:0,closest:selector=>selector.includes('textarea')?target:null},event={key,target,nativeEvent:{isComposing:false},defaultPrevented:false,stopped:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},...modifiers};await act(async()=>editor.inspection.keyDown(event));for(const fn of listeners.get('keydown')||[])fn(event);return event;}
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await update({});await run({update,press,calls,globalUndos,get current(){return editor.inspection;}});}
 finally{try{await act(async()=>root.unmount());}finally{for(const [key,original] of Object.entries(originals)){if(original.present)globalThis[key]=original.value;else delete globalThis[key];}}}
}
test('mounted actual readonly textarea consumes Ctrl/Meta undo redo without local or global document callbacks',()=>fixture(async f=>{
 for(const modifier of ['ctrlKey','metaKey'])for(const [key,shiftKey] of [['z',false],['z',true],['y',false]]){const event=await f.press(key,{[modifier]:true,shiftKey});assert.equal(event.defaultPrevented,true);assert.equal(event.stopped,true);}
 assert.deepEqual(f.calls,[]);assert.deepEqual(f.globalUndos,[]);
 for(const key of ['a','c']){const event=await f.press(key,{ctrlKey:true});assert.equal(event.defaultPrevented,false);assert.equal(event.stopped,false);}assert.deepEqual(f.calls,[]);
}));
test('mounted editable original keyboard undo/redo mapping remains unchanged and cannot bubble a duplicate',()=>fixture(async f=>{
 await f.update({readOnly:false});for(const modifier of ['ctrlKey','metaKey']){await f.press('z',{[modifier]:true});await f.press('z',{[modifier]:true,shiftKey:true});await f.press('y',{[modifier]:true});}
 assert.deepEqual(f.calls,['undo','redo','redo','undo','redo','redo']);assert.deepEqual(f.globalUndos,[]);
}));
test('mounted readonly guard also consumes shortcuts without optional callbacks and restores editable behavior on return',()=>fixture(async f=>{
 await f.update({onUndo:undefined,onRedo:undefined});const blocked=await f.press('z',{ctrlKey:true});assert.equal(blocked.defaultPrevented,true);assert.equal(blocked.stopped,true);await f.update({readOnly:false,onUndo:()=>f.calls.push('returned undo')});await f.press('z',{ctrlKey:true});assert.deepEqual(f.calls,['returned undo']);assert.deepEqual(f.globalUndos,[]);
}));
test('mounted editable pending and retained-failure gestures reach owned undo intent exactly once without global duplication',()=>fixture(async f=>{
 let release;const pending=new Promise(resolve=>{release=resolve;});await f.update({readOnly:false,onEdit:()=>pending});await act(async()=>{f.current.commit({start:0,end:1,sequence:'T'},1);});assert.ok(f.current.saving>0);
 try{for(const key of ['z','y']){const event=await f.press(key,{ctrlKey:true});assert.equal(event.defaultPrevented,true);}assert.deepEqual(f.calls,['undo','redo'],'pending gestures must not disappear instead of reaching the retained-intent owner');}
 finally{release();await act(async()=>{await pending;});}
 await f.update({onEdit:async()=>{throw new Error('SIMULATED failed save');}});await act(async()=>{f.current.commit({start:1,end:2,sequence:'A'},2);});assert.ok(f.current.failed);const failedGesture=await f.press('z',{ctrlKey:true});assert.equal(failedGesture.defaultPrevented,true);assert.deepEqual(f.calls,['undo','redo','undo']);assert.deepEqual(f.globalUndos,[]);
}));
