import test from 'node:test';
import assert from 'node:assert/strict';
import {createViewerKeyboardController} from '../src/viewer-keyboard-controller.js';

function fixture(){
 const listeners=new Map(),frames=new Map(),applied=[],unavailable=[];
 const element={tagName:'DIV',ownerDocument:{activeElement:null},closest:()=>null,
  addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);},
  focus(){this.ownerDocument.activeElement=this;}};
 element.focus();
 let context={owner:{},enabled:true,view:{center:500,span:200},readProjection:()=>[{coordinate:400,x:-1,y:0},{coordinate:600,x:1,y:0}]},next=0;
 const controller=createViewerKeyboardController({element,readContext:()=>context,applyView:(...args)=>applied.push(args),onUnavailable:reason=>unavailable.push(reason),scheduleFrame:fn=>{frames.set(++next,fn);return next;},cancelFrame:id=>frames.delete(id)});
 const event=(key='ArrowRight',extra={})=>({key,target:element,composedPath:()=>[element],defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...extra});
 return {element,listeners,frames,applied,unavailable,controller,event,setContext:value=>{context=value;},get context(){return context;},flush(){const work=[...frames.values()];frames.clear();for(const fn of work)fn();}};
}
test('local focused repeats compose one frame; native repeat release and blur retire work',()=>{
 const f=fixture();
 f.listeners.get('keydown')(f.event('ArrowRight',{repeat:true}));f.listeners.get('keydown')(f.event('ArrowRight',{repeat:true}));
 assert.equal(f.frames.size,1);f.flush();assert.equal(f.applied[0][0].center,540);
 f.listeners.get('keydown')(f.event('ArrowRight',{repeat:true}));
 const retired=[...f.frames.values()][0];f.listeners.get('keyup')(f.event());retired();assert.equal(f.applied.length,1);
 f.listeners.get('keydown')(f.event('ArrowRight',{repeat:true}));f.listeners.get('blur')();f.flush();assert.equal(f.applied.length,1);
});
test('IME, modifiers, native controls, menus and unfocused viewer retain their keys',()=>{
 const f=fixture();
 for(const extra of [{isComposing:true},{keyCode:229},{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{defaultPrevented:true},{target:{closest:()=>({})}}]){
  const event=f.event('ArrowRight',extra);f.listeners.get('keydown')(event);assert.equal(f.frames.size,0);
  if(!extra.defaultPrevented)assert.equal(event.defaultPrevented,false);
 }
 f.element.ownerDocument.activeElement={};const event=f.event();f.listeners.get('keydown')(event);assert.equal(event.defaultPrevented,false);
});
test('literal queued callbacks reject owner/ABA/modal/view/camera changes and disposal',()=>{
 for(const change of ['owner','modal','view','projection','dispose']){
  const f=fixture();f.listeners.get('keydown')(f.event('ArrowRight',{repeat:true}));const callback=[...f.frames.values()][0];
  if(change==='owner')f.setContext({...f.context,owner:{}});
  if(change==='modal')f.setContext({...f.context,modal:true});
  if(change==='view')f.setContext({...f.context,view:{center:501,span:200}});
  if(change==='projection')f.setContext({...f.context,readProjection:()=>[{coordinate:400,x:1,y:0},{coordinate:600,x:-1,y:0}]});
  if(change==='dispose')f.controller.dispose();
  callback();assert.equal(f.applied.length,0,change);
 }
 const f=fixture(),original=f.context;f.listeners.get('keydown')(f.event('ArrowRight',{repeat:true}));const old=[...f.frames.values()][0];
 f.controller.cancel();f.setContext({...original,owner:{}});f.setContext(original);old();assert.equal(f.applied.length,0);
 f.listeners.get('keydown')(f.event('ArrowRight',{repeat:true}));old();assert.equal(f.applied.length,0);f.flush();assert.equal(f.applied.length,1);
});
test('empty canvas focus does not steal controls; read-only replay presentation uses caller policy',()=>{
 const f=fixture();f.element.ownerDocument.activeElement=null;
 f.listeners.get('pointerdown')({button:0,target:{tagName:'CANVAS',closest:()=>null}});assert.equal(f.element.ownerDocument.activeElement,f.element);
 f.element.ownerDocument.activeElement=null;f.listeners.get('pointerdown')({button:0,target:{tagName:'BUTTON',closest:()=>({})}});assert.equal(f.element.ownerDocument.activeElement,null);
 f.element.focus();f.setContext({...f.context,readOnly:true,replay:true});f.listeners.get('keydown')(f.event('ArrowUp'));f.flush();assert.equal(f.applied.length,1);assert.equal(f.applied[0][1].replay,true);
});
test('clamped no-op and unavailable horizontal projection do not schedule frames',()=>{
 const f=fixture();f.setContext({...f.context,view:{center:900,span:200},bounds:{start:0,end:1000}});
 f.listeners.get('keydown')(f.event());assert.equal(f.frames.size,0);
 f.setContext({...f.context,readProjection:()=>null});f.listeners.get('keydown')(f.event());assert.equal(f.frames.size,0);assert.equal(f.unavailable.length,1);
});

 test('fresh owned key publishes before returning without a deferred frame',()=>{
 const f=fixture();const event=f.event();f.listeners.get('keydown')(event);
 assert.equal(event.defaultPrevented,true);assert.equal(f.applied.length,1);assert.equal(f.applied[0][0].center,520);assert.equal(f.frames.size,0);
 });
 test('leading key and bounded trailing repeats preserve every committed step',()=>{
 const f=fixture();const original=f.listeners.get('keydown');
 const commit=()=>{const latest=f.applied.at(-1);if(latest)f.setContext({...f.context,view:latest[0]});};
 original(f.event());assert.equal(f.applied.length,1);commit();
 for(let i=0;i<4;i++)original(f.event('ArrowRight',{repeat:true}));
 assert.equal(f.frames.size,1);assert.equal(f.applied.length,1);f.flush();assert.equal(f.applied.length,2);assert.equal(f.applied[1][0].center,600);commit();
 f.listeners.get('keyup')(f.event());assert.equal(f.frames.size,0);f.flush();assert.equal(f.applied.length,2);
 original(f.event('ArrowLeft'));assert.equal(f.applied.at(-1)[0].center,580);assert.equal(f.frames.size,0);
 });

test('fresh mixed directions use each committed clamped view and repeat tail stays current',()=>{
 const f=fixture();f.setContext({...f.context,bounds:{start:0,end:1000},view:{center:880,span:200}});
 const apply=key=>{const count=f.applied.length;f.listeners.get('keydown')(f.event(key));if(f.applied.length>count)f.setContext({...f.context,view:f.applied.at(-1)[0]});};
 apply('ArrowRight');assert.equal(f.context.view.center,900);apply('ArrowRight');assert.equal(f.applied.length,1,'bound no-op remains a no-op');
 apply('ArrowLeft');apply('ArrowLeft');apply('ArrowRight');assert.equal(f.context.view.center,880);assert.deepEqual(f.applied.map(row=>row[0].center),[900,880,860,880]);
 f.listeners.get('keydown')(f.event('ArrowLeft',{repeat:true}));f.listeners.get('keydown')(f.event('ArrowLeft',{repeat:true}));assert.equal(f.frames.size,1);f.flush();assert.equal(f.applied.at(-1)[0].center,840);
 const count=f.applied.length;f.listeners.get('keyup')(f.event('ArrowLeft'));f.flush();assert.equal(f.applied.length,count);
});
