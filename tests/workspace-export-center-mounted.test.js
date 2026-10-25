import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {createModalSession} from '../shared/modal-session.js';
import {useWorkspaceExportCenter} from '../src/use-workspace-export-center.js';

async function fixture(run){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas),session=createModalSession('actor/workspace'),owner={};
 let current,liveOwner=owner,sourceCurrent=true,modal=null,prepares=0,prepare=async()=>({name:'original.json',text:'{"unknown":9007199254740993}',type:'application/json'});
 const downloads=[],row={id:'original',label:'Original artifact',prepare:context=>{prepares++;return prepare(context);}},snapshot={label:'Saved revision 3',rows:[row],isCurrent:()=>sourceCurrent};
 function Host(){const value=useWorkspaceExportCenter({owner,isCurrent:()=>liveOwner===owner,capture:()=>snapshot,onOpen:()=>{session.intent();modal='export';},onClose:()=>{session.intent();modal=null;},captureModalSession:session.capture,isCurrentModalSession:session.isCurrent,download:(...args)=>downloads.push(args)});useLayoutEffect(()=>{current=value;});return null;}
 const render=()=>act(async()=>root.render(React.createElement(Host)));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  await run({get current(){return current;},row,snapshot,downloads,session,get prepares(){return prepares;},get modal(){return modal;},setPrepare:value=>{prepare=value;},retireSource:()=>{sourceCurrent=false;},retireOwner:()=>{liveOwner={};},render});
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}
test('opening export only captures metadata; explicit current download preserves producer bytes and reports browser request',()=>fixture(async f=>{
 await act(async()=>f.current.open());assert.equal(f.prepares,0);assert.deepEqual(f.downloads,[]);assert.equal(f.current.snapshot,f.snapshot);
 await act(async()=>f.current.exportRow(f.row));assert.equal(f.prepares,1);assert.deepEqual(f.downloads,[['original.json','{"unknown":9007199254740993}','application/json']]);assert.equal(f.current.phase.status,'requested');assert.match(f.current.phase.message,/Check your browser/);assert.equal(f.current.busy,false);
}));
test('held generation admits once and source retirement before React prevents download',()=>fixture(async f=>{
 let resolve;f.setPrepare(()=>new Promise(done=>{resolve=done;}));await act(async()=>f.current.open());let pending;
 await act(async()=>{pending=f.current.exportRow(f.row);});assert.equal(f.current.busy,true);
 await act(async()=>f.current.exportRow(f.row));assert.equal(f.prepares,1);
 f.retireSource();await act(async()=>{resolve({name:'stale.json',text:'NEVER'});await pending;});assert.deepEqual(f.downloads,[]);assert.equal(f.current.busy,false);assert.equal(f.current.available,false);assert.equal(f.current.phase.status,'stopped');assert.match(f.current.phase.message,/source changed/);
}));
test('close and reopen retain the current modal while old generation and literal callbacks retire',()=>fixture(async f=>{
 let resolve;f.setPrepare(()=>new Promise(done=>{resolve=done;}));await act(async()=>f.current.open());const oldSave=f.current.exportRow,oldClose=f.current.close;let pending;
 await act(async()=>{pending=oldSave(f.row);});await act(async()=>oldClose());await act(async()=>f.current.open());
 assert.equal(f.current.busy,true);await act(async()=>oldClose());assert.equal(f.modal,'export');await act(async()=>oldSave(f.row));assert.equal(f.prepares,1);
 await act(async()=>{resolve({name:'old.json',text:'NEVER'});await pending;});assert.deepEqual(f.downloads,[]);assert.equal(f.current.phase,null);assert.equal(f.current.available,true);assert.equal(f.current.busy,false);
}));
test('generation failure retains snapshot and retries only on another explicit current action',()=>fixture(async f=>{
 f.setPrepare(async()=>{throw Error('fixture generation failure');});await act(async()=>f.current.open());await act(async()=>f.current.exportRow(f.row));
 assert.equal(f.prepares,1);assert.equal(f.current.phase.status,'failed');assert.equal(f.current.snapshot,f.snapshot);assert.deepEqual(f.downloads,[]);
 f.setPrepare(async()=>({name:'retry.json',text:'original'}));await act(async()=>f.current.exportRow(f.row));assert.equal(f.prepares,2);assert.equal(f.downloads.length,1);
}));
test('external modal intent, actor retirement and foreign rows cannot borrow the original export opening',()=>fixture(async f=>{
 await act(async()=>f.current.open());await act(async()=>f.current.exportRow({...f.row}));assert.equal(f.prepares,0);
 f.session.intent();await act(async()=>f.current.exportRow(f.row));assert.equal(f.prepares,0);
 await act(async()=>f.current.open());f.retireOwner();await act(async()=>f.current.exportRow(f.row));assert.equal(f.prepares,0);assert.deepEqual(f.downloads,[]);
}));
test('closing an abort-aware archive read releases generation without requesting a download',()=>fixture(async f=>{
 let signal;f.setPrepare(context=>{signal=context.signal;return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Closed export','AbortError')),{once:true}));});
 await act(async()=>f.current.open());let pending;await act(async()=>{pending=f.current.exportRow(f.row);});assert.equal(signal.aborted,false);
 await act(async()=>{f.current.close();await pending;});assert.equal(signal.aborted,true);assert.equal(f.current.busy,false);assert.deepEqual(f.downloads,[]);
 f.setPrepare(async()=>({name:'new.json',text:'current'}));await act(async()=>f.current.open());await act(async()=>f.current.exportRow(f.row));assert.equal(f.downloads.length,1);assert.equal(f.downloads[0][0],'new.json');
}));

test('artifact metadata retirement cannot dispatch stale bytes after generation resolves',()=>fixture(async f=>{
 let reads=0;
 f.setPrepare(async()=>({get name(){reads++;f.retireSource();return 'retired.json';},text:'NEVER',type:'application/json'}));
 await act(async()=>f.current.open());await act(async()=>f.current.exportRow(f.row));
 assert.deepEqual(f.downloads,[]);assert.equal(reads,1);assert.equal(f.current.phase.status,'stopped');assert.equal(f.current.busy,false);
}));
