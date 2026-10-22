import test from 'node:test';
import assert from 'node:assert/strict';
const load=()=>import('../shared/scientific-destination-focus.js');
function documentFixture(){const listeners=new Map(),invoker={name:'invoker'};return {activeElement:invoker,addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(type,fn){if(listeners.get(type)===fn)listeners.delete(type);},emit(type,target={},isTrusted=true){listeners.get(type)?.({type,target,isTrusted});},get listenerCount(){return listeners.size;}};}
function field(disabled=false){return {disabled,isConnected:true,calls:0,focus(){this.calls++;}};}
test('focus is one-shot and waits for the exact lazy task and committed scope',async()=>{
 const {createScientificDestinationFocus}=await load(),controller=createScientificDestinationFocus(),document=documentFixture(),scope={},target=field(),heading=field(),request={id:'models.train',token:{},isCurrent:()=>true};
 const release=controller.begin({request,scope,panel:'training',document});assert.equal(document.listenerCount,3);
 assert.equal(controller.focus({},request.id,target,heading),false);assert.equal(controller.focus(scope,'models.generate',target,heading),false);assert.equal(target.calls,0);
 assert.equal(controller.focus(scope,request.id,target,heading),true);assert.equal(target.calls,1);assert.equal(document.listenerCount,0);
 assert.equal(controller.focus(scope,request.id,target,heading),false);release();assert.equal(target.calls,1);
 controller.begin({request:{...request},scope,panel:'training',document});assert.equal(document.listenerCount,0,'parent rerender must not rearm an already consumed token');
});
test('new user intent cancels lazy focus but original restoration and synthetic events do not',async()=>{
 const {createScientificDestinationFocus}=await load();
 for(const event of ['pointerdown','keydown','focusin']){
  const document=documentFixture(),scope={},controller=createScientificDestinationFocus(),target=field();controller.begin({scope,panel:'alphafold',document,request:{id:'protein.predict',token:{},isCurrent:()=>true}});
  document.emit('focusin',document.activeElement);document.emit(event,{},false);assert.equal(document.listenerCount,3);
  document.emit(event);assert.equal(controller.focus(scope,'protein.predict',target,field()),false);assert.equal(target.calls,0);assert.equal(document.listenerCount,0);
 }
});
test('owner retirement, closed/mismatched panels, replacement and ABA cannot revive a request',async()=>{
 const {createScientificDestinationFocus}=await load(),document=documentFixture(),controller=createScientificDestinationFocus(),oldScope={},nextScope={},target=field();let current=true;
 const request={id:'models.pretrained',token:{},isCurrent:()=>current},release=controller.begin({scope:oldScope,panel:'training',document,request});current=false;
 assert.equal(controller.focus(oldScope,request.id,target,field()),false);current=true;assert.equal(controller.focus(oldScope,request.id,target,field()),false);
 controller.begin({scope:oldScope,panel:'training',document,request});const releaseNext=controller.begin({scope:nextScope,panel:'training',document,request:{...request,token:{}}});release();
 assert.equal(controller.focus(oldScope,request.id,target,field()),false);assert.equal(controller.focus(nextScope,request.id,target,field()),true);releaseNext();
 controller.begin({scope:oldScope,panel:'alphafold',document,request});assert.equal(document.listenerCount,0);
 const unmount=controller.begin({scope:oldScope,panel:'training',document,request});unmount();assert.equal(controller.focus(oldScope,request.id,target,field()),false);
});
test('disabled control focuses only its matching heading and default-off does not listen',async()=>{
 const {createScientificDestinationFocus}=await load(),document=documentFixture(),controller=createScientificDestinationFocus(),scope={},target=field(true),heading=field();
 controller.begin({scope,panel:'training',document,request:null});assert.equal(document.listenerCount,0);
 controller.begin({scope,panel:'training',document,request:{id:'models.generate',token:{},isCurrent:()=>true}});assert.equal(controller.focus(scope,'models.generate',target,heading),true);assert.equal(target.calls,0);assert.equal(heading.calls,1);
 controller.begin({scope,panel:'training',document,request:{id:'models.pretrained',token:{},isCurrent:()=>true}});assert.equal(controller.focus(scope,'models.pretrained',null,heading),true);assert.equal(heading.calls,2,'unavailable historical field uses its matching explanation target');
 controller.begin({scope,panel:'training',document,request:{id:'models.generate',token:{},isCurrent:()=>{throw Error('retired');}}});assert.equal(document.listenerCount,0);
});
test('same-scope effect replay can finish pending focus; a throwing or detached native target is not retried',async()=>{
 const {createScientificDestinationFocus}=await load(),document=documentFixture(),controller=createScientificDestinationFocus(),scope={},request={id:'protein.existing',token:{},isCurrent:()=>true},target=field();
 const release=controller.begin({scope,panel:'alphafold',document,request});release();controller.begin({scope,panel:'alphafold',document,request});assert.equal(controller.focus(scope,request.id,target,field()),true);assert.equal(target.calls,1);
 const thrown={...request,token:{}};controller.begin({scope,panel:'alphafold',document,request:thrown});assert.equal(controller.focus(scope,request.id,{isConnected:true,focus(){throw Error('native focus unavailable');}},field()),false);assert.equal(document.listenerCount,0);
 controller.begin({scope,panel:'alphafold',document,request:thrown});assert.equal(document.listenerCount,0);
 controller.begin({scope,panel:'alphafold',document,request:{...request,token:{}}});assert.equal(controller.focus(scope,request.id,{...target,isConnected:false},field()),false);assert.equal(document.listenerCount,0);
});
