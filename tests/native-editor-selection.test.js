import test from 'node:test';
import assert from 'node:assert/strict';
import {ownedSelectionReceipt,nativeSelectionAllowed,attachNativeEditorSelection,attachNativeEditorInput} from '../shared/native-editor-selection.js';
function fixture(){const node=new EventTarget();Object.assign(node,{isConnected:true,value:'ACGTACGT',selectionStart:1,selectionEnd:3});node.ownerDocument={activeElement:node};const context={lifetime:'owner:locus',windowStart:0,strand:'+',sequence:node.value,revision:'r',sourceVersion:'v',visible:node.value};return {node,context,committed:{node,context,select:()=>true}};}

test('node beforeinput captures exact committed value and native type without cancelling input and retires cleanly',()=>{
 const {node,committed}=fixture(),captures=[];let current=committed,valid=true;
 committed.isCurrent=()=>valid;committed.captureInput=value=>captures.push(value);
 const off=attachNativeEditorInput(node,()=>current),dispatch=(extra={})=>{const event=new Event('beforeinput',{cancelable:true});Object.defineProperties(event,Object.fromEntries(Object.entries({inputType:'deleteWordBackward',...extra}).map(([key,value])=>[key,{value}])));node.dispatchEvent(event);assert.equal(event.defaultPrevented,false);};
 dispatch();assert.deepEqual(captures,[{value:'ACGTACGT',start:1,end:3,type:'deleteWordBackward'}]);
 dispatch({isComposing:true});dispatch({inputType:''});valid=false;dispatch();valid=true;
 node.ownerDocument.activeElement=null;dispatch();node.ownerDocument.activeElement=node;
 node.value='stale';dispatch();node.value=committed.context.visible;node.isConnected=false;dispatch();node.isConnected=true;
 current={...committed,node:{}};dispatch();current=committed;assert.equal(captures.length,1);
 off();dispatch();assert.equal(captures.length,1);
});
test('owned echo preserves selection metadata while differing native selection is eligible',()=>{
 const {node,context,committed}=fixture(),receipt=ownedSelectionReceipt(node,context);
 assert.equal(nativeSelectionAllowed(node,committed,receipt),false);node.selectionStart=4;node.selectionEnd=7;assert.equal(nativeSelectionAllowed(node,committed,receipt),true);
 for(const key of ['lifetime','windowStart','strand','sequence','revision','sourceVersion','visible'])assert.equal(nativeSelectionAllowed(node,{...committed,context:{...context,[key]:'changed'}},receipt),false,key);
 node.value='different';assert.equal(nativeSelectionAllowed(node,committed,null),false);node.value=context.visible;
 node.isConnected=false;assert.equal(nativeSelectionAllowed(node,committed,null),false);node.isConnected=true;node.ownerDocument.activeElement=null;assert.equal(nativeSelectionAllowed(node,committed,null),false);
});
test('native listener uses committed callback, honors declined composition/logical guard and removes itself',()=>{
 const {node,context}=fixture(),receipt={current:ownedSelectionReceipt(node,context)};let calls=0,blocked=true;
 let committed={node,context,select:()=>{if(blocked)return;calls++;return true;}};
 const off=attachNativeEditorSelection(node,()=>committed,receipt);
 node.dispatchEvent(new Event('select'));assert.equal(calls,0);
 node.selectionStart=4;node.selectionEnd=7;node.dispatchEvent(new Event('select'));assert.ok(receipt.current);assert.equal(calls,0);
 blocked=false;node.dispatchEvent(new Event('select'));assert.equal(calls,1);assert.equal(receipt.current,null);
 committed={node,context:{...context,strand:'-'},select:()=>{calls+=10;return true;}};node.dispatchEvent(new Event('select'));assert.equal(calls,11);
 off();node.dispatchEvent(new Event('select'));assert.equal(calls,11);
});
test('committed revision/source barrier suppresses queued echo but permits a new native selection without a gesture',()=>{
 for(const change of [{revision:'ack'},{lifetime:'other:locus',sourceVersion:'v2'},{strand:'-',windowStart:2}]){
  const {node,context}=fixture();const next={...context,...change};
  const receipt=ownedSelectionReceipt(node,next),committed={node,context:next,select:()=>true};
  assert.equal(nativeSelectionAllowed(node,committed,receipt),false);
  node.selectionStart=4;node.selectionEnd=7;assert.equal(nativeSelectionAllowed(node,committed,receipt),true);
 }
});
test('passive shadow or lifetime change fails closed until a matching committed mapping exists',()=>{
 const {node,context}=fixture();let shadow=context.sequence,lifetime=context.lifetime,calls=0;
 const committed={node,context,isCurrent:()=>shadow===context.sequence&&lifetime===context.lifetime,select:()=>{calls++;return true;}};
 const off=attachNativeEditorSelection(node,()=>committed,{current:null});
 shadow='TT';node.dispatchEvent(new Event('select'));assert.equal(calls,0);
 shadow=context.sequence;lifetime='new-owner';node.dispatchEvent(new Event('select'));assert.equal(calls,0);
 lifetime=context.lifetime;node.dispatchEvent(new Event('select'));assert.equal(calls,1);off();
});
test('two-stage owner transition rejects new owner with old shadow and then old DOM with new shadow',()=>{
 const {node,context}=fixture();let settled=context.lifetime,shadow=context.sequence,calls=0;
 let committedContext={...context,lifetime:'new-owner'};
 const read=()=>({node,context:committedContext,isCurrent:()=>settled===committedContext.lifetime&&shadow===committedContext.sequence,select:()=>{calls++;return true;}});
 const off=attachNativeEditorSelection(node,read,{current:null});
 node.dispatchEvent(new Event('select'));assert.equal(calls,0,'new committed owner still has old settled identity');
 settled='new-owner';shadow='TTTTTTTT';node.dispatchEvent(new Event('select'));assert.equal(calls,0,'passive reset changed shadow before DOM commit');
 committedContext={...committedContext,sequence:shadow,visible:shadow};node.value=shadow;node.dispatchEvent(new Event('select'));assert.equal(calls,1);off();
});
