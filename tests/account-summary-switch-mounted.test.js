import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import React,{act,useLayoutEffect,useState} from 'react';
import {useModalSession} from '../src/use-modal-session.js';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
const appSource=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),app=parse(appSource,{sourceType:'module',plugins:['jsx']});let modeNode,fieldNode,ownerNode;
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='FunctionDeclaration'&&node.id?.name==='changeAuthMode')modeNode=node;if(node.type==='FunctionDeclaration'&&node.id?.name==='changeAuthField')fieldNode=node;if(node.type==='FunctionDeclaration'&&node.id?.name==='accountPreparationOwnerCurrent')ownerNode=node;for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}walk(app);assert.ok(modeNode);assert.ok(fieldNode);assert.ok(ownerNode);
const actualFactory=node=>new Function('env','with(env){'+appSource.slice(ownerNode.start,ownerNode.end)+';return ('+appSource.slice(node.start,node.end)+');}');
const actualMode=actualFactory(modeNode),actualField=actualFactory(fieldNode);

const base={guest:false,userName:'SIMULATED researcher',mode:'register',name:'Private name draft',email:'private@example.test',password:'private retained password',onClose(){},onSignOut(){},onModeChange(){},onSubmit(){},onNameChange(){},onEmailChange(){},onPasswordChange(){}};
test('actual signed-in account starts with summary and an explicit Switch account action',()=>mountedChrome('AccountDialog',base,async f=>{
 const nodes=f.env.nativeNodes();assert.ok(nodes.some(node=>node.tag==='p'&&chromeText({props:node.props}).includes('Signed in as SIMULATED researcher')));
 assert.ok(nodes.some(node=>node.tag==='button'&&node.props.children==='Sign out'));
 assert.ok(nodes.some(node=>node.tag==='button'&&node.props.children==='Switch account'),'signed-in account needs an explicit switch step');
 assert.equal(nodes.filter(node=>node.tag==='form'&&node.props.hidden!==true).length,0,'credentials must not be the default signed-in task');
}));
test('actual guest account retains original controlled register fields and native constraints',()=>mountedChrome('AccountDialog',{...base,guest:true},async f=>{
 const fields=f.env.nativeNodes().filter(node=>node.tag==='input');assert.deepEqual(fields.map(node=>node.props['aria-label']),['Your name','Email','Password']);
 assert.deepEqual(fields.map(node=>node.props.value),[base.name,base.email,base.password]);assert.ok(fields.every(node=>node.props.required));assert.equal(fields[2].props.minLength,10);
 assert.equal(f.env.nativeNodes().find(node=>node.tag==='form').props.onSubmit,base.onSubmit);
}));
test('actual unknown-session account preserves explicit session retry and disabled auth submission',()=>mountedChrome('AccountDialog',{...base,sessionUnknown:true,sessionMessage:'SIMULATED session unconfirmed',onRetrySession:()=>{}},async f=>{
 const nodes=f.env.nativeNodes();assert.ok(nodes.some(node=>node.props['aria-label']==='Account session status'));assert.ok(nodes.some(node=>node.tag==='button'&&node.props.children==='Retry session check'));
 assert.equal(nodes.find(node=>node.tag==='button'&&node.props.type==='submit').props.disabled,true);assert.equal(nodes.find(node=>node.tag==='button'&&node.props.children==='Sign out').props.disabled,true);
}));

async function scoped(run,{actualModeChange=false,actualFieldChange=false}={}){
 const authority={current:{phase:'verified',userId:'SIMULATED-account'}},calls=[];let modalControls;
 function Parent({Component,props}){
  const [modal,setModal,capture,isCurrent]=useModalSession('SIMULATED-account','SIMULATED-work');
  const [mode,setAuthMode]=useState('register');
  const [auth,setAuth]=useState({name:base.name,email:base.email,password:base.password});
  useLayoutEffect(()=>{setModal('auth');},[]);modalControls={close:()=>setModal(null),reopen:()=>setModal('auth'),invalidate:()=>setModal(value=>value),capture,isCurrent};
  const callbackEnv={setModal,setAuth,setAuthMode,authIdentity:authority,user:{id:'SIMULATED-account'},statusIdentity:{current:{userId:'SIMULATED-account'}},captureModalSession:capture,isCurrentModalSession:isCurrent},field=actualField(callbackEnv);
  return modal==='auth'?React.createElement(Component,{...props,...(actualModeChange?{mode,onModeChange:actualMode(callbackEnv)}:{}),...(actualFieldChange?{...auth,onNameChange:(event,expected)=>field('name',event.target.value,expected),onEmailChange:(event,expected)=>field('email',event.target.value,expected),onPasswordChange:(event,expected)=>field('password',event.target.value,expected)}:{}),captureModalSession:capture,isCurrentModalSession:isCurrent}):null;
 }
 return mountedChrome('AccountDialog',{...base,accountOwner:authority.current,isCurrentAccountOwner:owner=>authority.current===owner,onSubmit:()=>calls.push('submit'),onSignOut:()=>calls.push('signout')},async f=>{
  const nodes=()=>f.env.nativeNodes(),button=label=>nodes().find(node=>node.tag==='button'&&node.props.children===label),form=()=>nodes().find(node=>node.tag==='form');
  await run({nodes,button,form,calls,authority,render:f.render,click:async label=>act(async()=>{button(label).props.onClick();}),modal:()=>modalControls});
 },{wrap:(Component,props)=>React.createElement(Parent,{Component,props})});
}
test('owned Switch and Cancel retain same controlled fields and never invoke auth callbacks',()=>scoped(async f=>{
 const fields=f.nodes().filter(node=>node.tag==='input');await f.click('Switch account');assert.equal(f.form().props.hidden,false);
 assert.ok(f.nodes().filter(node=>node.tag==='input').every((node,index)=>node===fields[index]));assert.deepEqual(fields.map(node=>node.props.value),[base.name,base.email,base.password]);
 await f.click('Cancel switching');assert.equal(f.form().props.hidden,true);assert.deepEqual(fields.map(node=>node.props.value),[base.name,base.email,base.password]);assert.deepEqual(f.calls,[]);
}));
test('retained Switch and Cancel retire on synchronous account replacement before React',()=>scoped(async f=>{
 const oldSwitch=f.button('Switch account').props.onClick;f.authority.current={};await act(async()=>{oldSwitch();});assert.equal(f.form().props.hidden,true);
 await f.render({accountOwner:f.authority.current});await f.click('Switch account');const oldCancel=f.button('Cancel switching').props.onClick;
 f.authority.current={};await act(async()=>{oldCancel();});await f.render({accountOwner:f.authority.current});assert.equal(f.form().props.hidden,true);await f.click('Switch account');await act(async()=>{oldCancel();});assert.equal(f.form().props.hidden,false);
}));
test('old disclosure callback cannot borrow a rotated modal opening in the same account session',()=>scoped(async f=>{
 const oldSwitch=f.button('Switch account').props.onClick;await act(async()=>{f.modal().invalidate();});await act(async()=>{oldSwitch();});assert.equal(f.form().props.hidden,true);
 await f.render({userName:'Harmless label refresh'});await f.click('Switch account');assert.equal(f.form().props.hidden,true,'rerender must not recapture a revoked modal opening');
 await act(async()=>{f.modal().close();});await act(async()=>{f.modal().reopen();});await act(async()=>{oldSwitch();});assert.equal(f.form().props.hidden,true);await f.click('Switch account');assert.equal(f.form().props.hidden,false);
}));
for(const flag of ['pending','sessionUnknown'])test(`owned account ${flag} preserves summary and denies retained switching`,()=>scoped(async f=>{
 const old=f.button('Switch account').props.onClick;await f.render({[flag]:true});assert.equal(f.button('Switch account').props.disabled,true);await act(async()=>{old();});assert.equal(f.form().props.hidden,true);assert.deepEqual(f.calls,[]);
}));
test('unmounted and prior local disclosure callbacks cannot reopen a retired presentation',()=>scoped(async f=>{
 const oldSwitch=f.button('Switch account').props.onClick;await f.click('Switch account');const oldCancel=f.button('Cancel switching').props.onClick;await f.click('Cancel switching');await act(async()=>{oldSwitch();});assert.equal(f.form().props.hidden,true);
 await f.click('Switch account');await act(async()=>{oldCancel();});assert.equal(f.form().props.hidden,false);await act(async()=>{f.modal().close();});await act(async()=>{oldSwitch();oldCancel();});assert.equal(f.form(),undefined);
}));
test('incomplete supplied account scope visibly denies switching without a silent enabled action',()=>mountedChrome('AccountDialog',{...base,accountOwner:{}},async f=>{
 const nodes=f.env.nativeNodes(),button=nodes.find(node=>node.tag==='button'&&node.props.children==='Switch account');assert.equal(button.props.disabled,true);assert.ok(nodes.some(node=>node.props.role==='status'&&chromeText({props:node.props}).includes('not ready')));
 await act(async()=>{button.props.onClick();});assert.equal(f.env.nativeNodes().find(node=>node.tag==='form').props.hidden,true);
}));
test('reentrant current-owner reader cannot authorize switching after replacing its own authority',()=>scoped(async f=>{
 const owner=f.authority.current;let reads=0;await f.render({isCurrentAccountOwner:expected=>{reads++;if(reads===1){f.authority.current={};return expected===owner;}return false;}});
 await f.click('Switch account');assert.equal(f.form().props.hidden,true);assert.equal(reads,2);
}));
test('actual App auth mode change keeps current explicit switching usable while retiring its old UI callbacks',()=>scoped(async f=>{
 await f.click('Switch account');const oldCancel=f.button('Cancel switching').props.onClick;
 await f.click('Sign in');assert.deepEqual(f.nodes().filter(node=>node.tag==='input').map(node=>node.props['aria-label']),['Email','Password']);
 await act(async()=>{oldCancel();});assert.equal(f.form().props.hidden,false,'prior mode callback must not adopt the replacement opening');
 await f.click('Cancel switching');assert.equal(f.form().props.hidden,true,'current Cancel must remain usable after actual modal mode rotation');
},{actualModeChange:true}));
test('actual App credential edit preserves current Cancel while retiring the previous opening callbacks',()=>scoped(async f=>{
 await f.click('Switch account');const oldCancel=f.button('Cancel switching').props.onClick,input=f.nodes().find(node=>node.tag==='input'&&node.props['aria-label']==='Email');
 await act(async()=>{input.props.onChange({target:{value:'newer-private@example.test'}});});assert.equal(f.nodes().find(node=>node.tag==='input'&&node.props['aria-label']==='Email').props.value,'newer-private@example.test');
 await act(async()=>{oldCancel();});assert.equal(f.form().props.hidden,false,'prior credential callback must not adopt the replacement opening');
 await f.click('Cancel switching');assert.equal(f.form().props.hidden,true,'current Cancel must remain usable after actual credential modal rotation');
},{actualFieldChange:true}));

for(const mismatch of ['missing','owner','prior','unchanged','accessor','async'])test(`scoped account rejects ${mismatch} preparation successor without accepting a new UI ticket`,()=>scoped(async f=>{
 await f.click('Switch account');let getterReads=0,callbackCalls=0,promise;
 await f.render({onModeChange:(_mode,expected)=>{callbackCalls++;if(mismatch!=='unchanged')f.modal().invalidate();const reply={owner:expected.owner,previousSession:expected.session,session:f.modal().capture()};
  if(mismatch==='missing')return undefined;if(mismatch==='owner')reply.owner={};if(mismatch==='prior')reply.previousSession={};if(mismatch==='accessor')Object.defineProperty(reply,'owner',{get(){getterReads++;return expected.owner;}});if(mismatch==='async')return promise=Promise.resolve(reply);return reply;}});
 await f.click('Sign in');if(promise)await promise;
 assert.equal(callbackCalls,1);assert.equal(getterReads,0,'receipt getters are never invoked');assert.equal(f.form().props.hidden,false);assert.ok(f.nodes().some(node=>node.props['aria-label']==='Account preparation status'&&chromeText({props:node.props}).includes('Close and reopen Account')));
}));
test('successful scoped preparation invokes its parent once despite a retained repeated callback before React',()=>scoped(async f=>{
 await f.click('Switch account');let calls=0;await f.render({onModeChange:(_mode,expected)=>{calls++;f.modal().invalidate();return {owner:expected.owner,previousSession:expected.session,session:f.modal().capture()};}});
 const retained=f.button('Sign in').props.onClick;await act(async()=>{retained();retained();});assert.equal(calls,1);await f.click('Cancel switching');assert.equal(f.form().props.hidden,true);
}));
test('preparation callback reentrancy cannot invoke another account disclosure before its receipt is validated',()=>scoped(async f=>{
 await f.click('Switch account');let calls=0;await f.render({onModeChange:(_mode,expected)=>{calls++;f.button('Cancel switching').props.onClick();f.modal().invalidate();return {owner:expected.owner,previousSession:expected.session,session:f.modal().capture()};}});
 await f.click('Sign in');assert.equal(calls,1);assert.equal(f.form().props.hidden,false);await f.click('Cancel switching');assert.equal(f.form().props.hidden,true);
}));
test('newer modal ABA after parent preparation wins over its returned intermediate receipt',()=>scoped(async f=>{
 await f.click('Switch account');let calls=0;await f.render({onModeChange:(_mode,expected)=>{calls++;f.modal().invalidate();const reply={owner:expected.owner,previousSession:expected.session,session:f.modal().capture()};f.modal().close();f.modal().reopen();return reply;}});
 const retained=f.button('Sign in').props.onClick;await act(async()=>{retained();});assert.equal(calls,1);assert.ok(f.nodes().some(node=>node.props['aria-label']==='Account preparation status'));await act(async()=>{retained();});assert.equal(calls,1);
}));
test('owner replacement inside preparation cannot publish a successor into the replacement account',()=>scoped(async f=>{
 await f.click('Switch account');let calls=0;await f.render({onModeChange:(_mode,expected)=>{calls++;f.modal().invalidate();const reply={owner:expected.owner,previousSession:expected.session,session:f.modal().capture()};f.authority.current={phase:'verified',userId:'SIMULATED-B'};return reply;}});
 await f.click('Sign in');assert.equal(calls,1);await f.render({accountOwner:f.authority.current});assert.equal(f.form().props.hidden,true);await f.click('Switch account');assert.equal(f.form().props.hidden,false);
}));
test('pending preparation disables current mode tabs and denies their retained callbacks',()=>scoped(async f=>{
 await f.click('Switch account');let calls=0;await f.render({onModeChange:()=>{calls++;}});const retained=f.button('Sign in').props.onClick;
 await f.render({pending:true});assert.equal(f.button('Sign in').props.disabled,true);await act(async()=>{retained();});assert.equal(calls,0);
}));
test('reentrant owner admission reader cannot recursively invoke the same disclosure',()=>scoped(async f=>{
 let once=true,reads=0;await f.render({isCurrentAccountOwner:expected=>{reads++;if(once){once=false;f.button('Switch account').props.onClick();}return expected===f.authority.current;}});
 await f.click('Switch account');assert.equal(f.form().props.hidden,false);assert.equal(reads,2);assert.deepEqual(f.calls,[]);
}));
for(const flag of ['pending','sessionUnknown'])test(`legacy unscoped ${flag} keeps original mode and local field delegation`,()=>mountedChrome('AccountDialog',{...base,guest:true,[flag]:true,onModeChange:()=>{}},async f=>{
 const signIn=f.env.nativeNodes().find(node=>node.tag==='button'&&node.props.children==='Sign in');assert.notEqual(signIn.props.disabled,true,'scoped pending policy must not alter omitted-scope legacy tabs');
 const email=f.env.nativeNodes().find(node=>node.tag==='input'&&node.props['aria-label']==='Email');assert.notEqual(email.props.readOnly,true);assert.equal(email.props.onChange,base.onEmailChange);
}));
