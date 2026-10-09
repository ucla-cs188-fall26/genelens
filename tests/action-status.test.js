import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {createActionStatus,actionStatusText,recoveryFor} from '../shared/action-status.js';
import {ActionStatusText,RecoveryInventory} from '../src/ActionStatus.js';

test('pending guard is synchronous through queued operations, rejection and completion',()=>{
  const store=createActionStatus();
  const initial=store.getSnapshot();let notifications=0;
  store.subscribe(()=>notifications++);
  store.setPending(n=>n+1);store.setPending(n=>n+1);
  assert.equal(store.getSnapshot().pending,2);
  store.setPending(n=>Math.max(0,n-1));
  assert.equal(store.getSnapshot().pending,1);
  store.setPending(n=>Math.max(0,n-1));store.setPending(n=>Math.max(0,n-1));
  assert.equal(store.getSnapshot().pending,0);
  assert.equal(notifications,4);assert.equal(initial.pending,0);assert.ok(Object.isFrozen(initial));
  assert.throws(()=>store.setPending(-1),/nonnegative/);
});

test('notification iteration is bounded when subscribers resubscribe or publish reentrantly',()=>{
  const store=createActionStatus();let calls=0,unsubscribe;
  const listener=()=>{calls++;unsubscribe();unsubscribe=store.subscribe(listener);if(store.getSnapshot().pending===1)store.setPending(2);};
  unsubscribe=store.subscribe(listener);
  store.setPending(1);
  assert.equal(calls,2);assert.equal(store.getSnapshot().pending,2);
  unsubscribe();store.setPending(3);assert.equal(calls,2);
});

test('late completion cannot replace another workspace or user inventory; pending is queue-global',()=>{
  const a={workspaceId:'a',userId:'u'},b={workspaceId:'b',userId:'u'},other={workspaceId:'b',userId:'v'};
  let current=a;const store=createActionStatus(()=>current);
  store.setPending(1);store.setRecovery(3,a);current=b;
  assert.equal(recoveryFor(store.getSnapshot(),b),0);
  store.setRecovery(2,b);const snapshot=store.getSnapshot();store.setRecovery(0,a);
  assert.equal(store.getSnapshot(),snapshot);assert.equal(recoveryFor(snapshot,b),2);
  current=other;store.setRecovery(0,b);assert.equal(recoveryFor(store.getSnapshot(),other),0);
  current=null;store.setRecovery(0,null);store.setRecovery(5,other);
  assert.equal(store.getSnapshot().recovery,0);assert.equal(store.getSnapshot().pending,1);
  store.setPending(n=>n-1);assert.equal(store.getSnapshot().pending,0);
  assert.equal(createActionStatus().getSnapshot().pending,0);
});

test('save labels preserve busy, pending, view, collaboration and local recovery precedence',()=>{
  const identity={workspaceId:'a',userId:'u'};
  const status={pending:0,recovery:2,recoveryIdentity:identity};
  const options={identity,footer:true,online:true};
  assert.equal(actionStatusText(status,options),'Sync pending · 2 local operation(s)');
  assert.equal(actionStatusText(status,{...options,networkOnline:false}),'Offline · 2 local operation(s)');
  assert.equal(actionStatusText(status,{...options,footer:false}),'Sync pending · 2 local operation(s)');
  assert.equal(actionStatusText(status,{...options,busy:'Saving'}),'Saving');
  assert.equal(actionStatusText({...status,pending:1},options),'Syncing changes…');
  assert.equal(actionStatusText(status,{...options,viewDirty:true}),'Syncing changes…');
  assert.equal(actionStatusText({...status,recovery:0},{...options,online:false}),'Collaboration reconnecting');
});

test('both labels refuse saved claim for scoped recovery or unjournaled local DNA',()=>{
 const identity={workspaceId:'a',userId:'u'},status={pending:0,recovery:2,recoveryIdentity:identity};
 for(const footer of [false,true]){
  const options={identity,footer,online:true};
  assert.equal(actionStatusText(status,options),'Sync pending · 2 local operation(s)');
  const clean={...status,recovery:0};
  assert.equal(actionStatusText(clean,{...options,draftPending:true}),'Sync pending · unsynced local DNA');
  assert.equal(actionStatusText(clean,{...options,draftPending:true,networkOnline:false}),'Offline · unsynced local DNA');
  assert.equal(actionStatusText(clean,{...options,draftPending:true,busy:'Saving'}),'Saving');
  assert.equal(actionStatusText({...clean,pending:1},{...options,draftPending:true}),'Syncing changes…');
  assert.equal(actionStatusText(clean,{...options,draftPending:false}),'Live · all changes saved');
  assert.equal(actionStatusText(status,{...options,identity:{workspaceId:'b',userId:'u'}}),'Live · all changes saved');
  assert.equal(actionStatusText(status,{...options,identity:{workspaceId:'a',userId:'other'}}),'Live · all changes saved');
 }
});

test('mounted header/footer agree through memory-only draft, recovery, owner switch and restored clear',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const a={workspaceId:'a',userId:'u'},b={workspaceId:'b',userId:'u'};let identity=a;
 const store=createActionStatus(()=>identity),visible={};
 function Label({footer,draftPending,owner}){visible[footer?'footer':'header']=ActionStatusText({store,identity:owner,draftPending,footer,online:true});return null;}
 function Parent({draftPending=false}){return React.createElement(React.Fragment,null,[false,true].map(footer=>React.createElement(Label,{key:String(footer),footer,draftPending,owner:identity})));}
 const canvas={width:10,height:10},root=createRoot(canvas);
 const draw=draftPending=>act(async()=>root.render(React.createElement(Parent,{draftPending})));
 const both=expected=>{assert.equal(visible.header,expected);assert.equal(visible.footer,expected);};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  await draw(true);both('Sync pending · unsynced local DNA');
  await act(async()=>store.setRecovery(1,a));both('Sync pending · 1 local operation(s)');
  await draw(false);both('Sync pending · 1 local operation(s)');
  identity=b;await draw(false);both('Live · all changes saved');
  await act(async()=>store.setRecovery(0,a));both('Live · all changes saved');
  identity=a;await draw(false);both('Sync pending · 1 local operation(s)');
  await act(async()=>store.setRecovery(0,a));both('Live · all changes saved');
 }finally{await act(async()=>root.unmount());}
});

test('mounted recovery subscriber updates without rerendering its App-like parent, and disposes',async()=>{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const identity={workspaceId:'a',userId:'u'},store=createActionStatus(()=>identity);
  let parents=0,children=0,visible=-1;
  function Parent(){parents++;return React.createElement(RecoveryInventory,{store,identity},count=>{children++;visible=count;return null;});}
  const canvas={width:100,height:100};
  const root=createRoot(canvas);
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Parent)));
  assert.equal(parents,1);assert.equal(visible,0);
  await act(async()=>{store.setPending(1);store.setRecovery(1,identity);});
  assert.equal(parents,1);assert.equal(visible,1);assert.ok(children>1);
  await act(async()=>root.render(null));const before=children;
  await act(async()=>store.setRecovery(0,identity));assert.equal(children,before);
  await act(async()=>root.unmount());
});

test('isolated label reads current dirty ref and network state on count publication',async()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const network={onLine:true};Object.defineProperty(globalThis,'navigator',{configurable:true,value:network});
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const identity={workspaceId:'a',userId:'u'},store=createActionStatus(()=>identity),dirty={current:true};
  let parents=0,visible;
  // Invoke the production hook-bearing text component in a null host wrapper:
  // Fiber supplies React's actual reconciler, without requiring a DOM renderer.
  function Label(){visible=ActionStatusText({store,identity,viewDirtyRef:dirty,online:true,footer:true});return null;}
  function Parent(){parents++;return React.createElement(Label);}
  const canvas={width:100,height:100},root=createRoot(canvas);
  try {
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1});
    await act(async()=>root.render(React.createElement(Parent)));
    assert.equal(visible,'Syncing changes…');
    dirty.current=false;network.onLine=false;
    await act(async()=>store.setRecovery(2,identity));
    assert.equal(parents,1);assert.equal(visible,'Offline · 2 local operation(s)');
    dirty.current=true;
    await act(async()=>store.setRecovery(1,identity));
    assert.equal(parents,1);assert.equal(visible,'Syncing changes…');
  } finally {
    await act(async()=>root.unmount());
    if(descriptor)Object.defineProperty(globalThis,'navigator',descriptor);else delete globalThis.navigator;
  }
});
