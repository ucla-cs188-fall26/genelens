import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState,useLayoutEffect} from 'react';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {transform} from 'esbuild';
import {useModalSession} from '../src/use-modal-session.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';

const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),app=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.find(node=>node.type==='ExportDefaultDeclaration').declaration;
const callbacks=app.body.body.filter(node=>node.type==='FunctionDeclaration'&&['accountPreparationOwnerCurrent','changeAuthField','changeAuthMode'].includes(node.id?.name)),dialog=app.body.body.find(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id?.name==='accountDialog'));
assert.equal(callbacks.length,3);assert.ok(dialog);
const jsx=(await transform('function actualAccount(){'+source.slice(dialog.start,dialog.end)+';return accountDialog;}',{loader:'jsx',format:'esm'})).code;
const bind=new Function('env','with(env){'+callbacks.map(node=>source.slice(node.start,node.end)).join('\n')+';'+jsx+';return actualAccount();}');

// Actual App JSX scope/callback junction + actual Account/Modal/useModalSession.
// Native hosts and auth request callbacks are controlled. No browser focus or
// real auth request/server security assertion follows from these checks.
async function fixture(run,{noUser=false}={}){
 const user=noUser?null:{id:'SIMULATED-App-account',name:'SIMULATED researcher',guest:false},identity={current:{phase:'verified',userId:user?.id??null}},statusIdentity={current:{userId:user?.id??null}},calls=[];let current;
 function Parent({Component,props}){
  const [modal,setModal,captureModalSession,isCurrentModalSession]=useModalSession(props.user?.id??null,null),[auth,setAuth]=useState({name:'Private name',email:'private@example.test',password:'retained private password'}),[authMode,setAuthMode]=useState('register');
  useLayoutEffect(()=>{setModal('auth');},[]);
  const element=bind({React,AccountDialog:Component,modal,setModal,user:props.user,auth,authMode,setAuth,setAuthMode,authIdentity:identity,statusIdentity,captureModalSession,isCurrentModalSession,authPhase:props.authPhase||'verified',authSessionError:'',retrySessionCheck:()=>calls.push('retry'),signOut:()=>calls.push('signout'),signIn:()=>calls.push('signin')});
  useLayoutEffect(()=>{current={element,auth,authMode,setModal,capture:captureModalSession,isCurrent:isCurrentModalSession};});
  return element;
 }
 return mountedChrome('AccountDialog',{user},async f=>{
  const nodes=()=>f.env.nativeNodes(),button=label=>nodes().find(node=>node.tag==='button'&&node.props.children===label),field=label=>nodes().find(node=>node.tag==='input'&&node.props['aria-label']===label);
  await run({get current(){return current;},identity,statusIdentity,calls,nodes,button,field,render:f.render,click:label=>act(async()=>{button(label).props.onClick();}),change:(label,value)=>act(async()=>{field(label).props.onChange({target:{value}});})});
 },{wrap:(Component,props)=>React.createElement(Parent,{Component,props})});
}

test('actual App passes literal auth owner/modal scope and forwards all preparation metadata to original callbacks',()=>fixture(async f=>{
 assert.equal(f.current.element.props.accountOwner,f.identity.current);assert.equal(f.current.element.props.isCurrentAccountOwner(f.identity.current),true);const opening=f.current.capture();
 await f.click('Switch account');const oldCancel=f.button('Cancel switching').props.onClick,email=f.field('Email');await f.change('Email','next-private@example.test');assert.equal(f.current.auth.email,'next-private@example.test');assert.ok(f.field('Email')===email,'literal email host survives accepted edit');assert.equal(f.current.isCurrent(opening),false,'original auth ACK scope remains invalidated');
 await act(async()=>{oldCancel();});assert.equal(f.nodes().find(node=>node.tag==='form').props.hidden,false);await f.change('Your name','Next private name');await f.change('Password','new retained private password');await f.click('Sign in');assert.equal(f.current.authMode,'login');await f.click('Cancel switching');assert.equal(f.nodes().find(node=>node.tag==='form').props.hidden,true);await f.click('Switch account');assert.equal(f.field('Email').props.value,'next-private@example.test');assert.equal(f.field('Password').props.value,'new retained private password');assert.deepEqual(f.calls,[]);
}));
test('actual App root predicate denies a retained field callback before React after auth session replacement',()=>fixture(async f=>{
 await f.click('Switch account');const old=f.field('Email').props.onChange,before=f.current.auth;f.identity.current={phase:'verified',userId:'SIMULATED-B'};f.statusIdentity.current={userId:'SIMULATED-B'};
 await act(async()=>{old({target:{value:'obsolete@example.test'}});});assert.equal(f.current.auth,before);assert.deepEqual(f.calls,[]);
 await f.render({user:{id:'SIMULATED-B',name:'Same displayed name',guest:false}});assert.equal(f.nodes().find(node=>node.tag==='form').props.hidden,true);assert.equal(f.current.element.props.accountOwner,f.identity.current);
}));
test('actual App verified no-user preparation keeps guest fields and current mode route available',()=>fixture(async f=>{
 assert.equal(f.current.element.props.accountOwner.userId,null);assert.equal(f.current.element.props.isCurrentAccountOwner(f.identity.current),true);await f.change('Email','login@example.test');await f.click('Sign in');assert.equal(f.current.auth.email,'login@example.test');assert.equal(f.current.authMode,'login');assert.deepEqual(f.calls,[]);
},{noUser:true}));
test('actual App pending/unknown presentation retains session retry and denies new preparation',()=>fixture(async f=>{
 await f.click('Switch account');const old=f.field('Email').props.onChange,before=f.current.auth;f.identity.current={phase:'unknown',userId:'SIMULATED-App-account'};
 await f.render({authPhase:'unknown'});await act(async()=>{old({target:{value:'obsolete@example.test'}});});assert.equal(f.current.auth,before);assert.equal(f.button('Retry session check').props.disabled,false);assert.equal(f.nodes().find(node=>node.tag==='button'&&node.props.type==='submit').props.disabled,true);assert.deepEqual(f.calls,[]);
}));
test('actual App credential ABA retires old field/mode/Cancel callbacks while current unchanged text remains usable',()=>fixture(async f=>{
 await f.click('Switch account');const oldEmail=f.field('Email').props.onChange,oldMode=f.button('Sign in').props.onClick,oldCancel=f.button('Cancel switching').props.onClick;
 await f.change('Email','intermediate@example.test');await f.change('Email','private@example.test');
 await act(async()=>{oldEmail({target:{value:'obsolete@example.test'}});oldMode();oldCancel();});assert.equal(f.current.auth.email,'private@example.test');assert.equal(f.current.authMode,'register');assert.equal(f.nodes().find(node=>node.tag==='form').props.hidden,false);
 await f.click('Cancel switching');assert.equal(f.nodes().find(node=>node.tag==='form').props.hidden,true);assert.deepEqual(f.calls,[]);
}));
for(const phase of ['pending','unknown'])test(`actual App guest ${phase} fields retain DOM/draft but advertise their denied edit capability`,()=>fixture(async f=>{
 const email=f.field('Email'),password=f.field('Password'),oldChange=email.props.onChange,before=f.current.auth,oldSession=f.current.capture();f.identity.current={phase,userId:null};
 await act(async()=>{f.current.setModal(value=>value);});await f.render({authPhase:phase});assert.equal(f.current.isCurrent(oldSession),false);assert.equal(f.current.element.props.accountOwner,f.identity.current);
 assert.ok(f.field('Email')===email&&f.field('Password')===password,'same child fields survive current phase presentation');await act(async()=>{oldChange({target:{value:'old callback edit'}});f.field('Email').props.onChange({target:{value:'current pending edit'}});});assert.equal(f.current.auth,before);assert.equal(email.props.value,before.email);assert.equal(password.props.value,before.password);assert.equal(f.button('Sign in').props.disabled,true);
 assert.ok(f.nodes().filter(node=>node.tag==='input').every(node=>node.props.readOnly===true),'actual guest fields cannot look editable when preparation guard denies their edits');
 assert.match(f.current.element.props.sessionMessage,phase==='pending'?/Verifying browser session/:/Browser session unknown/);if(phase==='unknown')assert.equal(f.button('Retry session check').props.disabled,false);assert.deepEqual(f.calls,[]);
},{noUser:true}));
