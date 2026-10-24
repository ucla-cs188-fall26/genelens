import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';

const require=createRequire(import.meta.url),source=await readFile(new URL('../src/AnchoredNoteEditor.jsx',import.meta.url),'utf8');
const body=source.slice(source.indexOf('export function AnchoredNoteEditor(')).replace('return <section','capture(<section').replace('</section>;\n}', '</section>);return null;\n}').replace('</section>;\r\n}', '</section>);return null;\r\n}');
const moduleSource=`import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};import {noteDraftRecord,readNoteDraft} from ${JSON.stringify(new URL('../shared/annotation-note-draft.js',import.meta.url).href)};const annotationCoordinates=()=>'';let capture;export function setup(fn){capture=fn;}\n${body}`;
const {code}=await transform(moduleSource,{loader:'jsx',format:'esm'}),editor=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

async function mounted(run){
 const priorStorage=globalThis.localStorage,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,values=new Map(),calls=[],pending=[],errors=[];let tree,deny=false,denyBackup=false,mount=0,unmounted=false;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:key=>{if(deny)throw Error('Storage blocked');return values.get(key)??null;},setItem:(key,value)=>{if(deny||denyBackup&&key.endsWith(':unreviewed-source'))throw Error('Storage blocked');values.set(key,String(value));},removeItem:key=>{if(deny)throw Error('Storage blocked');values.delete(key);}};
 const canvas={width:20,height:20},root=createRoot(canvas);editor.setup(value=>tree=value);
 let props={annotation:{id:'note',label:'Original',start:0,end:2},workspaceId:'A',userId:'u',onClose(){},onError:message=>errors.push(message),onSave:payload=>{calls.push(payload);return new Promise((resolve,reject)=>pending.push({resolve,reject}));}};
 const find=predicate=>{function visit(node){if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of [node.props?.children].flat(Infinity)){const found=visit(child);if(found)return found;}return null;}return visit(tree);};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(editor.AnchoredNoteEditor,{...props,key:mount})));};
 const input=()=>find(node=>node.props?.['aria-label']===(props.compact?`Rename annotation ${props.annotation.id}`:'Edit anchored annotation text'));
 const type=async value=>act(async()=>input().props.onChange({target:{value}}));
 const blur=async()=>act(async()=>input().props.onBlur());
 const status=()=>find(node=>node.props?.role==='status').props.children;
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  await run({values,calls,pending,errors,render,input,type,blur,status,find,unmount:async()=>{await act(async()=>root.unmount());unmounted=true;},deny:value=>{deny=value;},denyBackup:value=>{denyBackup=value;},remount:async()=>{mount++;await render({});}});
 }finally{if(!unmounted)await act(async()=>root.unmount());if(priorStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=priorStorage;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
}

test('note rejected save cannot overwrite newer input including text ABA',{timeout:30000},async()=>{
 for(const aba of [false,true])await mounted(async f=>{
  await f.type('Submitted');await f.blur();await f.type('Newer');if(aba)await f.type('Submitted');
  await act(async()=>f.pending[0].reject(Error('Earlier save failed')));assert.deepEqual(f.errors,[]);assert.equal(f.status(),'Local only');assert.equal(JSON.parse(f.values.get('biolens:annotation-draft:u:A:note')).text,aba?'Submitted':'Newer');
 });
});

test('note rejected save cannot notify after blocked ABA or canonical label change',{timeout:30000},async()=>{
 for(const remote of [false,true])await mounted(async f=>{
  await f.type('Submitted');await f.blur();
  if(remote)await f.render({annotation:{id:'note',label:'Remote',start:0,end:2}});else{await f.render({readOnly:true});await f.render({readOnly:false});}
  await act(async()=>f.pending[0].reject(Error('Obsolete save failed')));assert.deepEqual(f.errors,[]);assert.equal(f.input().props.value,'Submitted');assert.equal(JSON.parse(f.values.get('biolens:annotation-draft:u:A:note')).text,'Submitted');
  if(!remote){assert.equal(f.status(),'Sync failed','Same unchanged local draft retains actionable failure after blocked ABA');assert.ok(f.find(node=>node.type==='button'&&node.props.children==='Retry annotation save'));await act(async()=>new Promise(resolve=>setTimeout(resolve,800)));assert.equal(f.calls.length,1,'No fresh automatic mutation after failed original request');}
  else assert.match(f.status(),/Annotation changed remotely/,'Changed-baseline review still has precedence');
 });
});

test('note current rejection remains actionable while unmounted rejection retains draft without notification',{timeout:30000},async()=>{
 await mounted(async f=>{await f.type('Submitted');await f.blur();await act(async()=>f.pending[0].reject(Error('Current failure')));assert.deepEqual(f.errors,['Current failure']);assert.equal(f.status(),'Sync failed');});
 await mounted(async f=>{await f.type('Submitted');await f.blur();await f.unmount();await act(async()=>f.pending[0].reject(Error('Late failure')));assert.deepEqual(f.errors,[]);assert.equal(JSON.parse(f.values.get('biolens:annotation-draft:u:A:note')).text,'Submitted');});
});

test('compact rename synchronizes untouched remote labels and never submits a focus-only blur',()=>mounted(async f=>{
 await f.render({compact:true});assert.equal(f.input().props.value,'Original');assert.equal(f.find(node=>node.type==='section').props.className,'anchored-note-editor anchored-note-editor-compact');
 await f.render({annotation:{id:'note',label:'Remote label',start:0,end:2}});
 assert.equal(f.input().props.value,'Remote label');await f.blur();assert.equal(f.calls.length,0);
}));

test('compact rename retains a conflicting local draft until explicit discard without a write',()=>mounted(async f=>{
 await f.render({compact:true});await f.type('Local rename');
 await f.render({annotation:{id:'note',label:'Remote label',start:0,end:2}});
 assert.equal(f.input().props.value,'Local rename');await f.blur();assert.equal(f.calls.length,0);
 const discard=f.find(node=>node.type==='button'&&node.props.children==='Discard local annotation draft');
 await act(async()=>discard.props.onClick());assert.equal(f.input().props.value,'Remote label');await f.blur();assert.equal(f.calls.length,0);
 await f.remount();assert.equal(f.input().props.value,'Remote label');
}));

test('compact rename preserves long annotation text and isolates rejected save from another owner',()=>mounted(async f=>{
 const long='L'.repeat(450);await f.render({compact:true,annotation:{id:'note',label:long,start:0,end:2}});
 assert.equal(f.input().props.value,long);await f.blur();assert.equal(f.calls.length,0);
 await f.type('My rename');await f.blur();assert.equal(f.calls.length,1);
 await f.render({workspaceId:'B',userId:'other',annotation:{id:'note',label:'Other owner',start:0,end:2}});
 await act(async()=>f.pending[0].reject(Error('Old failure')));
 assert.equal(f.input().props.value,'Other owner');assert.doesNotMatch(f.status(),/Sync failed/);
 assert.equal(JSON.parse(f.values.get('biolens:annotation-draft:u:A:note')).text,'My rename');
}));

test('compact rename failed save retains text, blocks stale callbacks read-only, and permits deliberate retry',()=>mounted(async f=>{
 await f.render({compact:true});await f.type('Retry me');await f.blur();
 await act(async()=>f.pending[0].reject(Error('Offline')));assert.equal(f.input().props.value,'Retry me');assert.equal(f.status(),'Sync failed');
 const retry=f.find(node=>node.type==='button'&&node.props.children==='Retry annotation save');
 await f.render({readOnly:true});await act(async()=>retry.props.onClick());await f.blur();assert.equal(f.calls.length,1);
 await f.render({readOnly:false});await act(async()=>f.find(node=>node.type==='button'&&node.props.children==='Retry annotation save').props.onClick());
 assert.equal(f.calls.length,2);assert.equal(f.calls[1].label,'Retry me');await act(async()=>f.pending[1].resolve());
}));

test('actual annotation editor retains B when A acknowledges, deduplicates A blur, and restores B on immediate remount',()=>mounted(async f=>{
 await f.type('Draft A');await f.blur();await f.blur();assert.equal(f.calls.length,1,'Repeated blur shares the in-flight save');
 await f.type('Draft B');
 await act(async()=>f.pending[0].resolve());
 assert.equal(JSON.parse(f.values.get('biolens:annotation-draft:u:A:note')).text,'Draft B');assert.equal(JSON.parse(f.values.get('biolens:annotation-draft:u:A:note')).baselineLabel,'Draft A');assert.equal(f.status(),'Local only');
 await f.render({annotation:{id:'note',label:'Draft A',start:0,end:2}});
 await f.remount();assert.equal(f.input().props.value,'Draft B');assert.equal(f.calls.length,1,'Reload recovery does not force the pending debounce or invent a save');
 await f.blur();assert.equal(f.calls.length,2);assert.equal(f.calls[1].label,'Draft B');await act(async()=>f.pending[1].resolve());
 assert.equal(f.values.has('biolens:annotation-draft:u:A:note'),false);assert.equal(f.status(),'Saved');
}));

test('annotation draft storage failure stays visible and editable, while replay blocks save dispatch',()=>mounted(async f=>{
 f.deny(true);await f.type('Still editable');assert.equal(f.input().props.value,'Still editable');assert.match(f.status(),/Local persistence unavailable.*copy its text before reload/);
 await f.blur();assert.equal(f.calls.length,1);await act(async()=>f.pending[0].resolve());assert.match(f.status(),/Local persistence unavailable/);
 await f.render({readOnly:true});assert.equal(f.input().props.readOnly,true);assert.equal(f.input().props.disabled,false);await f.blur();assert.equal(f.calls.length,1);
 await f.remount();assert.match(f.status(),/Local persistence unavailable/);
}));

test('serialized annotation saves retain newer text after failure and do not write another owner',()=>mounted(async f=>{
 await f.type('Draft A');await f.blur();await f.type('Draft B');await f.blur();assert.equal(f.calls.length,1);
 await act(async()=>f.pending[0].reject(Error('Save failed')));assert.equal(f.calls.length,1,'Failed A is not retried through queued blur');assert.equal(JSON.parse(f.values.get('biolens:annotation-draft:u:A:note')).text,'Draft B');
 await f.render({workspaceId:'B',userId:'other'});assert.equal(f.input().props.value,'Original');assert.equal(f.calls.length,1);assert.equal(JSON.parse(f.values.get('biolens:annotation-draft:u:A:note')).text,'Draft B');
}));

test('ID-only legacy drafts require explicit review and cannot attach to copied or foreign notes',()=>mounted(async f=>{
 f.values.set('biolens:annotation-draft:note','Unknown legacy draft');await f.remount();
 assert.equal(f.input().props.value,'Original');assert.equal(f.calls.length,0);assert.equal(f.values.has('biolens:annotation-draft:u:A:note'),false);
 assert.equal(f.find(node=>node.props?.['aria-label']==='Legacy annotation draft preview').props.value,'Unknown legacy draft');
 await f.render({workspaceId:'Copy',userId:'other'});assert.equal(f.input().props.value,'Original');assert.equal(f.calls.length,0);
 const recover=f.find(node=>node.type==='button'&&node.props.children==='Recover and save legacy draft to this note');await act(async()=>recover.props.onClick());
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].label,'Unknown legacy draft');assert.equal(JSON.parse(f.values.get('biolens:annotation-draft:other:Copy:note')).text,'Unknown legacy draft');
 await act(async()=>f.pending[0].resolve());assert.equal(f.values.get('biolens:annotation-draft:note'),'Unknown legacy draft','Original unowned record is never deleted through another scope');
}));

test('reverting text to its original label while A is pending still saves the intended final text after A acknowledges',()=>mounted(async f=>{
 await f.type('Draft A');await f.blur();await f.type('Original');await act(async()=>f.pending[0].resolve());
 assert.equal(JSON.parse(f.values.get('biolens:annotation-draft:u:A:note')).text,'Original');assert.equal(f.status(),'Local only');
 await act(async()=>new Promise(resolve=>setTimeout(resolve,800)));
 assert.equal(f.calls.length,2);assert.equal(f.calls[1].label,'Original');await act(async()=>f.pending[1].resolve());assert.equal(f.status(),'Saved');
}));

test('reload and runtime collaborator changes retain draft B and require one explicit reviewed application',()=>mounted(async f=>{
 await f.type('Draft B');await f.render({annotation:{id:'note',label:'Collaborator C',start:0,end:2}});
 assert.equal(f.input().props.value,'Draft B');assert.match(f.status(),/Annotation changed remotely/);await f.blur();assert.equal(f.calls.length,0);
 await f.remount();assert.equal(f.input().props.value,'Draft B');assert.match(f.status(),/Annotation changed remotely/);
 await act(async()=>new Promise(resolve=>setTimeout(resolve,800)));assert.equal(f.calls.length,0,'Normal debounce cannot overwrite collaborator C');
 assert.equal(f.find(node=>node.props?.['aria-label']==='Current saved annotation text').props.value,'Collaborator C');
 const apply=f.find(node=>node.type==='button'&&node.props.children==='Apply reviewed annotation draft');await act(async()=>apply.props.onClick());
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].label,'Draft B');assert.equal(JSON.parse(f.values.get('biolens:annotation-draft:u:A:note')).baselineLabel,'Collaborator C');
 await act(async()=>f.pending[0].resolve());assert.equal(f.values.has('biolens:annotation-draft:u:A:note'),false);
}));

test('self optimistic A does not advance B baseline until ack, and unrelated C prevents late A from legitimating B',()=>mounted(async f=>{
 await f.type('Draft A');await f.blur();await f.type('Draft B');
 await f.render({annotation:{id:'note',label:'Draft A',start:0,end:2}});
 assert.equal(JSON.parse(f.values.get('biolens:annotation-draft:u:A:note')).baselineLabel,'Original');assert.doesNotMatch(f.status(),/changed remotely/);
 await f.render({annotation:{id:'note',label:'Collaborator C',start:0,end:2}});assert.match(f.status(),/changed remotely/);
 await act(async()=>f.pending[0].resolve());
 const record=JSON.parse(f.values.get('biolens:annotation-draft:u:A:note'));assert.equal(record.text,'Draft B');assert.equal(record.baselineLabel,'Original');assert.match(f.status(),/changed remotely/);
 await f.blur();assert.equal(f.calls.length,1,'Late accepted A cannot autoapply B over C');
}));

test('scoped plaintext and mismatched structured identity are retained for review without attachment or upload',()=>mounted(async f=>{
 const key='biolens:annotation-draft:u:A:note';f.values.set(key,'Older unversioned text');await f.remount();assert.equal(f.input().props.value,'Original');assert.equal(f.calls.length,0);assert.equal(f.values.get(key),'Older unversioned text');
 const foreign=JSON.stringify({schema:'biolens-note-draft/1',identity:{workspaceId:'Other',userId:'foreign',annotationId:'note'},text:'Foreign',baselineLabel:'Original'});
 f.values.set(key,foreign);await f.remount();assert.equal(f.input().props.value,'Original');await f.blur();assert.equal(f.calls.length,0);assert.equal(f.values.get(key),foreign);
}));

test('already acknowledged scoped draft is reconciled before a subsequent collaborator label arrives',()=>mounted(async f=>{
 const key='biolens:annotation-draft:u:A:note';f.values.set(key,JSON.stringify({schema:'biolens-note-draft/1',identity:{workspaceId:'A',userId:'u',annotationId:'note'},text:'Original',baselineLabel:'Older'}));
 await f.remount();assert.equal(f.input().props.value,'Original');assert.equal(f.values.has(key),false);assert.equal(f.status(),'Saved');
 await f.render({annotation:{id:'note',label:'Collaborator C',start:0,end:2}});assert.equal(f.input().props.value,'Collaborator C');assert.equal(f.status(),'Saved');assert.equal(f.calls.length,0);
}));

test('typing a new draft preserves unknown original through acknowledgment and reload in one bounded recovery slot',()=>mounted(async f=>{
 const key='biolens:annotation-draft:u:A:note';f.values.set(key,'Unknown original');await f.remount();await f.type('New text');
 assert.equal(f.values.get(`${key}:unreviewed-source`),'Unknown original');assert.equal(JSON.parse(f.values.get(key)).text,'New text');
 await f.blur();await act(async()=>f.pending[0].resolve());await f.render({annotation:{id:'note',label:'New text',start:0,end:2}});await f.remount();
 assert.equal(f.input().props.value,'New text');assert.equal(f.find(node=>node.props?.['aria-label']==='Legacy annotation draft preview').props.value,'Unknown original');
 assert.equal(f.values.size,1,'Only the fixed backup slot remains after acknowledged primary cleanup');
}));

test('occupied or unavailable backup retains unknown primary while newest text remains editable',()=>mounted(async f=>{
 const key='biolens:annotation-draft:u:A:note';f.values.set(key,'Unknown original');f.values.set(`${key}:unreviewed-source`,'Earlier unknown');await f.remount();await f.type('Newest');
 assert.equal(f.values.get(key),'Unknown original');assert.equal(f.values.get(`${key}:unreviewed-source`),'Earlier unknown');assert.equal(f.input().props.value,'Newest');assert.match(f.status(),/recovery slot/);
 f.values.delete(`${key}:unreviewed-source`);f.denyBackup(true);await f.type('Still newest');assert.equal(f.values.get(key),'Unknown original');assert.equal(f.input().props.value,'Still newest');assert.match(f.status(),/Local persistence unavailable/);
}));

test('remount at a matching historical label never acknowledges a journal and return to live C requires review',()=>mounted(async f=>{
 const key='biolens:annotation-draft:u:A:note',raw=JSON.stringify({schema:'biolens-note-draft/1',identity:{workspaceId:'A',userId:'u',annotationId:'note'},text:'Draft B',baselineLabel:'Original'});
 f.values.set(key,raw);await f.render({readOnly:true,annotation:{id:'note',label:'Draft B',start:0,end:2}});await f.remount();
 assert.equal(f.values.get(key),raw);assert.equal(f.input().props.value,'Draft B');assert.match(f.status(),/retained during read-only inspection/);await f.blur();assert.equal(f.calls.length,0);
 await f.render({annotation:{id:'note',label:'Older historical text',start:0,end:2}});assert.equal(f.values.get(key),raw);assert.equal(f.input().props.value,'Draft B');
 await f.render({readOnly:false,annotation:{id:'note',label:'Collaborator C',start:0,end:2}});assert.match(f.status(),/changed remotely/);await f.blur();assert.equal(f.calls.length,0);assert.equal(f.values.get(key),raw);
}));

test('same-mounted historical changes do not adopt draft B or legitimize its baseline before returning live C',()=>mounted(async f=>{
 await f.type('Draft B');const key='biolens:annotation-draft:u:A:note',raw=f.values.get(key);
 await f.render({readOnly:true,annotation:{id:'note',label:'Draft B',start:0,end:2}});await f.render({annotation:{id:'note',label:'Another historical label',start:0,end:2}});
 assert.equal(f.values.get(key),raw);assert.equal(f.input().props.value,'Draft B');assert.equal(f.calls.length,0);
 await f.render({readOnly:false,annotation:{id:'note',label:'Collaborator C',start:0,end:2}});assert.match(f.status(),/changed remotely/);assert.equal(f.values.get(key),raw);await f.blur();assert.equal(f.calls.length,0);
}));

test('genuine in-flight save acknowledgement uses the last live label while replay diverges, then live C stays a conflict',()=>mounted(async f=>{
 await f.type('Draft A');await f.blur();await f.type('Draft B');await f.render({readOnly:true,annotation:{id:'note',label:'Historical C',start:0,end:2}});
 await act(async()=>f.pending[0].resolve());const key='biolens:annotation-draft:u:A:note',record=JSON.parse(f.values.get(key));
 assert.equal(record.text,'Draft B');assert.equal(record.baselineLabel,'Draft A','The real accepted operation, not historical C, advances the baseline');assert.equal(f.calls.length,1);
 await f.render({readOnly:false,annotation:{id:'note',label:'Collaborator C',start:0,end:2}});assert.match(f.status(),/changed remotely/);await f.blur();assert.equal(f.calls.length,1);assert.equal(JSON.parse(f.values.get(key)).baselineLabel,'Draft A');
}));

test('return from historical matching B to genuinely live B reconciles once and subsequent C remains authoritative',()=>mounted(async f=>{
 const key='biolens:annotation-draft:u:A:note',raw=JSON.stringify({schema:'biolens-note-draft/1',identity:{workspaceId:'A',userId:'u',annotationId:'note'},text:'Draft B',baselineLabel:'Original'});
 f.values.set(key,raw);await f.render({readOnly:true,annotation:{id:'note',label:'Draft B',start:0,end:2}});await f.remount();assert.equal(f.values.get(key),raw);
 await f.render({readOnly:false});assert.equal(f.values.has(key),false);assert.equal(f.status(),'Saved');
 await f.render({annotation:{id:'note',label:'Collaborator C',start:0,end:2}});assert.equal(f.input().props.value,'Collaborator C');assert.equal(f.status(),'Saved');assert.equal(f.calls.length,0);
}));
