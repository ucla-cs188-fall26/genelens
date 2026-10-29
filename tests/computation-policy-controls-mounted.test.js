import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {pressNumeric} from './helpers/numeric-keyboard-events.js';

// Real component/hooks/strict actor singleton; only HTTP/hash completion and
// native host rendering are controlled. No server/provider/scientific Run.
const key=Symbol.for('biolens.policy-controls.fixture'),nodes=new Set();
function Host({tag,children,...props}){
 const ref=useRef({});
 useLayoutEffect(()=>{const node=ref.current;node.tag=tag;node.props={...props,children};nodes.add(node);return()=>nodes.delete(node);});
 return React.createElement(React.Fragment,null,children);
}
const native=(tag,props,...children)=>React.createElement(typeof tag==='string'?Host:tag,typeof tag==='string'?{...props,tag}:props,...children);
const require=createRequire(import.meta.url),reactURL=pathToFileURL(require.resolve('react')).href;
const data=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
globalThis[key]={native};
const proxy=data(`import React from ${JSON.stringify(reactURL)};export * from ${JSON.stringify(reactURL)};export default {...React,createElement:globalThis[Symbol.for('biolens.policy-controls.fixture')].native};`);
const aliases=new Map([
 [new URL('../src/api.js',import.meta.url).href,data(`export const api=(...args)=>globalThis[Symbol.for('biolens.policy-controls.fixture')].request(...args);`)],
 [new URL('../shared/analysis-run.js',import.meta.url).href,data(`export {canonicalInput} from ${JSON.stringify(new URL('../shared/analysis-run.js',import.meta.url).href)};export const inputHash=input=>globalThis[Symbol.for('biolens.policy-controls.fixture')].hash(input);`)],
]);
const compiled=await actualJsxCompiler({aliases})(new URL('../src/ComputationPolicyControls.jsx',import.meta.url));
const Component=(await import(data(Buffer.from(compiled.split(',')[1],'base64').toString().split(JSON.stringify(reactURL)).join(JSON.stringify(proxy))))).default;
const text=value=>Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text(value.props.children):value==null?'':String(value);
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};

async function fixture(run){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 activateWorkspaceFieldActor('policy-actor-A');
 const requests=[],authorizations=[],errors=[];
 let props={workspaceId:'policy-work',action:'optimization',provider:'local-optimizer',input:{sequence:'ACGT'},readOnly:false,mutationsAllowed:true,consentGranted:true,sourceContext:{genome:'custom',chrom:'policy',start:0,sequenceRevision:'working-exact-17',revision:'WRONG-OLD-FIELD'},onAuthorization:value=>authorizations.push(value),onError:value=>errors.push(value)};
 let respond=async call=>call.body?{id:'current-policy',mode:call.body.mode}:{policies:[]};
 let hash=input=>Promise.resolve((input.sequence==='ACGT'?'a':'b').repeat(64));
 globalThis[key].request=(url,body)=>{const call={url,body,actorEpoch:workspaceFieldStore.actorVersion()};requests.push(call);return respond(call);};
 globalThis[key].hash=input=>hash(input);
 const root=createRoot({width:20,height:20});let closed=false;
 const render=patch=>act(async()=>{props={...props,...patch};root.render(React.createElement(Component,props));});
 const field=name=>{
  const label=[...nodes].find(node=>node.tag==='label'&&text(node.props.children).trimStart().startsWith(name));assert.ok(label,`field ${name}`);
  const child=React.Children.toArray(label.props.children).find(element=>React.isValidElement(element)&&['input','select'].includes(element.props.tag));assert.ok(child);return child.props;
 };
 const button=name=>{const node=[...nodes].find(node=>node.tag==='button'&&text(node.props.children)===name);assert.ok(node,`button ${name}`);return node.props;};
 const change=(name,value)=>act(async()=>field(name).onChange({target:{value:String(value),checked:value}}));
 const click=name=>act(async()=>button(name).onClick());
 const close=async()=>{if(!closed){closed=true;await act(async()=>root.unmount());}};
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  await run({requests,authorizations,errors,render,field,button,change,click,close,text:()=>text([...nodes].find(node=>node.tag==='details')?.props.children),respond:fn=>{respond=fn;},hash:fn=>{hash=fn;}});
 }finally{await close();activateWorkspaceFieldActor(null);globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}

test('current verified explicit policy creation preserves original manual authorization and performs no POST on open',async()=>fixture(async f=>{
 assert.equal(f.requests.filter(call=>call.body).length,0);
 await f.change('Policy name','Manual exact input');await f.change('Maximum jobs',7);
 await f.click('Authorize this bounded input');
 const posts=f.requests.filter(call=>call.body);assert.equal(posts.length,1);
 assert.equal(posts[0].body.maxRuns,7);assert.equal(posts[0].body.inputHash,'a'.repeat(64));assert.equal(posts[0].body.mode,undefined);
 assert.ok(f.authorizations.some(value=>value.trigger==='policy'&&value.policyId==='current-policy'));assert.deepEqual(f.errors,[]);
}));
for(const label of ['Maximum jobs','Expires in hours'])test('actual policy '+label+' retains empty partial drafts and restores only a committed value',()=>fixture(async f=>{
 await f.change('Policy name','Numeric policy');const held=f.button('Authorize this bounded input').onClick;await f.change(label,'');assert.equal(f.field(label).value,'','Empty text must not become zero.');assert.equal(f.button('Authorize this bounded input').disabled,true);await act(async()=>held());assert.equal(f.requests.filter(call=>call.body).length,0);
 await f.change(label,'-');assert.equal(f.field(label).value,'-');await pressNumeric({props:f.field(label)},{key:'Enter'});assert.equal(f.requests.filter(call=>call.body).length,0);assert.ok(f.text().includes(label));
 for(const event of [{key:'Escape',isComposing:true},{key:'Escape',nativeEvent:{isComposing:true}},{key:'Escape',keyCode:229},{key:'Escape',metaKey:true}])assert.deepEqual(await pressNumeric({props:f.field(label)},event),{prevented:0,stopped:0});
 await pressNumeric({props:f.field(label)},{key:'Escape'});assert.equal(f.field(label).value,1);await f.change(label,'7');await pressNumeric({props:f.field(label)},{key:'Enter'});assert.equal(f.field(label).value,7);assert.equal(f.requests.filter(call=>call.body).length,0);
 await f.click('Authorize this bounded input');const post=f.requests.find(call=>call.body);assert.ok(post);if(label==='Maximum jobs')assert.equal(post.body.maxRuns,7);else assert.ok(post.body.expiresAt>Date.now()+6*3600000);
}));
test('actual policy invalid numeric intent blocks a previously captured Create before React',()=>fixture(async f=>{
 await f.change('Policy name','No stale budget');const create=f.button('Authorize this bounded input').onClick,change=f.field('Maximum jobs').onChange;
 await act(async()=>{change({target:{value:''}});await create();});assert.equal(f.requests.filter(call=>call.body).length,0);assert.equal(f.field('Maximum jobs').value,'');
}));
test('actual policy numeric drafts survive prepared-input and automatic-mode changes without borrowing old field callbacks',()=>fixture(async f=>{
 await f.change('Policy name','Retained numeric policy');await f.change('Maximum jobs','7');const oldKeys=f.field('Maximum jobs').onKeyDown;await f.render({input:{sequence:'GGGG'}});assert.equal(f.field('Maximum jobs').value,'7');await pressNumeric({props:f.field('Maximum jobs')},{key:'Escape'},oldKeys);assert.equal(f.field('Maximum jobs').value,'7');
 await f.change('Automatically execute',true);assert.equal(f.field('Maximum jobs').value,1);assert.equal(f.field('Maximum jobs').disabled,true);await f.change('Expires in hours','');assert.equal(f.field('Expires in hours').value,'');assert.equal(f.button('Arm one immediate automatic run').disabled,true);await f.click('Arm one immediate automatic run');assert.equal(f.requests.filter(call=>call.body).length,0);
 await pressNumeric({props:f.field('Expires in hours')},{key:'Escape'});await f.click('Arm one immediate automatic run');const post=f.requests.find(call=>call.body);assert.equal(post.body.maxRuns,1);assert.equal(post.body.mode,'automatic-exact-once');assert.deepEqual(post.body.input,{sequence:'GGGG'});assert.equal(f.field('Maximum jobs').value,7,'Separate manual budget survives the exact-once policy.');
}));
for(const initial of [true,false])for(const timing of ['after React','before React'])test(`actual retained ${initial?'automatic':'manual'} Create refuses changed policy mode ${timing}`,()=>fixture(async f=>{
 await f.change('Policy name','Current mode only');await f.change('Maximum jobs','7');await pressNumeric({props:f.field('Maximum jobs')},{key:'Enter'});if(initial)await f.change('Automatically execute',true);
 const label=value=>value?'Arm one immediate automatic run':'Authorize this bounded input',held=f.button(label(initial)).onClick,next=!initial;
 if(timing==='after React'){await f.change('Automatically execute',next);await act(async()=>held());}
 else{const choose=f.field('Automatically execute').onChange;await act(async()=>{choose({target:{value:String(next),checked:next}});await held();});}
 assert.equal(f.requests.filter(call=>call.body).length,0,'Retired mode must not create either authorization or an immediate automatic run.');await f.click(label(next));const posts=f.requests.filter(call=>call.body);assert.equal(posts.length,1);assert.equal(posts[0].body.maxRuns,next?1:7);assert.equal(posts[0].body.mode,next?'automatic-exact-once':undefined);assert.equal(posts[0].body.confirmAutomatic,next?true:undefined);
}));
for(const initial of [true,false])test(`actual ${initial?'automatic':'manual'} policy mode ABA cannot revive a retired Create`,()=>fixture(async f=>{
 await f.change('Policy name','Mode ABA');await f.change('Maximum jobs','7');await pressNumeric({props:f.field('Maximum jobs')},{key:'Enter'});if(initial)await f.change('Automatically execute',true);const label=value=>value?'Arm one immediate automatic run':'Authorize this bounded input',held=f.button(label(initial)).onClick;
 await f.change('Automatically execute',!initial);await f.change('Automatically execute',initial);await act(async()=>held());assert.equal(f.requests.filter(call=>call.body).length,0);await f.click(label(initial));const posts=f.requests.filter(call=>call.body);assert.equal(posts.length,1);assert.equal(posts[0].body.maxRuns,initial?1:7);assert.equal(posts[0].body.mode,initial?'automatic-exact-once':undefined);
}));
test('actual producer pending-input guard refuses a retained policy action before React without inventing scientific source metadata',()=>fixture(async f=>{
 let current=true;await f.render({isInputCurrent:()=>current});await f.change('Policy name','Original seed input');const authorize=f.button('Authorize this bounded input').onClick;current=false;await act(async()=>authorize());assert.equal(f.requests.filter(call=>call.body).length,0);assert.equal(f.authorizations.filter(value=>value.trigger==='policy').length,0);
 current=true;await f.click('Authorize this bounded input');assert.equal(f.requests.filter(call=>call.body).length,1);assert.equal(f.requests.find(call=>call.body).body.mode,undefined);
}));

test('source summary uses the actual prepared sequenceRevision, never the unrelated revision field',async()=>fixture(async f=>{
 assert.match(f.text(),/working-exact-17/);assert.doesNotMatch(f.text(),/WRONG-OLD-FIELD/);
}));

test('automatic mode exposes a fixed one-job budget while retaining the separate manual draft',async()=>fixture(async f=>{
 await f.change('Policy name','One exact run');await f.change('Maximum jobs',7);
 await f.change('Automatically execute',true);
 assert.equal(f.field('Maximum jobs').value,1);assert.equal(f.field('Maximum jobs').disabled,true);
 await f.click('Arm one immediate automatic run');
 const post=f.requests.find(call=>call.body);assert.equal(post.body.maxRuns,1);assert.equal(post.body.mode,'automatic-exact-once');assert.equal(post.body.confirmAutomatic,true);assert.equal(post.body.consent,true);
 assert.deepEqual(post.body.input,{sequence:'ACGT'});assert.equal(f.field('Maximum jobs').value,7);
}));

test('held creation cannot select policy or issue refresh after prepared input/source replacement',async()=>fixture(async f=>{
 const held=deferred();f.respond(call=>call.body?held.promise:Promise.resolve({policies:[]}));
 await f.change('Policy name','Original');let pending;
 await act(async()=>{pending=f.button('Authorize this bounded input').onClick();});
 assert.equal(f.requests.filter(call=>call.body).length,1);
 await f.render({input:{sequence:'TGCA'},sourceContext:{genome:'custom',chrom:'replacement',start:5,sequenceRevision:'replacement-revision'}});
 const before=f.requests.length;
 held.resolve({id:'old-input-policy'});await act(async()=>pending);
 assert.equal(f.requests.length,before,'retired successful mutation must not start another private read');
 assert.equal(f.authorizations.some(value=>value.policyId==='old-input-policy'),false);
}));

test('literal old input callback cannot issue while replacement hash is pending; permission revocation still blocks current callback',async()=>fixture(async f=>{
 await f.change('Policy name','Original');const stale=f.button('Authorize this bounded input').onClick,held=deferred();
 f.hash(()=>held.promise);await f.render({input:{sequence:'TGCA'}});
 await act(async()=>stale());assert.equal(f.requests.filter(call=>call.body).length,0);
 held.resolve('b'.repeat(64));await act(async()=>Promise.resolve());
 await f.render({mutationsAllowed:false});await act(async()=>f.button('Authorize this bounded input').onClick());
 assert.equal(f.requests.filter(call=>call.body).length,0);
}));

test('verified actor retirement and equal-ID reactivation do not adopt held private policy inventory',async()=>fixture(async f=>{
 await f.change('Policy name','Actor A');const held=deferred();
 f.respond(()=>held.promise);let pending;
 await act(async()=>{pending=f.button('Refresh policy status').onClick();});
 await act(async()=>activateWorkspaceFieldActor(null));
 assert.equal(f.button('Authorize this bounded input').disabled,true,'unverified actor availability is separate from an epoch');
 f.respond(()=>Promise.resolve({policies:[]}));
 await act(async()=>activateWorkspaceFieldActor('policy-actor-A'));
 held.resolve({policies:[{id:'retired-secret',name:'RETIRED PRIVATE POLICY',action:'optimization',provider:'local-optimizer',enabled:true,inputHash:'a'.repeat(64),expiresAt:Date.now()+10000,maxRuns:1}]});
 await act(async()=>pending);assert.doesNotMatch(f.text(),/RETIRED PRIVATE POLICY/);
}));

test('unmounted literal policy creation callback cannot dispatch a new mutation',async()=>fixture(async f=>{
 await f.change('Policy name','Unmounted');const stale=f.button('Authorize this bounded input').onClick;
 await f.close();await stale();assert.equal(f.requests.filter(call=>call.body).length,0);
}));

test('synchronous mutable input replacement cannot reuse its previously prepared digest before another render',async()=>fixture(async f=>{
 const input={sequence:'ACGT'};await f.render({input});await f.change('Policy name','Mutable caller');
 const stale=f.button('Authorize this bounded input').onClick;
 input.sequence='TGCA';await act(async()=>stale());
 assert.equal(f.requests.filter(call=>call.body).length,0);
}));

test('revoked then restored consent or permission never revives a literal pre-retirement callback',async()=>fixture(async f=>{
 await f.change('Policy name','Retired capability');const stale=f.button('Authorize this bounded input').onClick;
 await f.render({consentGranted:false});await act(async()=>stale());
 await f.render({consentGranted:true});await act(async()=>stale());
 assert.equal(f.requests.filter(call=>call.body).length,0);
 const beforeReadonly=f.button('Authorize this bounded input').onClick;
 await f.render({readOnly:true});await f.render({readOnly:false});await act(async()=>beforeReadonly());
 assert.equal(f.requests.filter(call=>call.body).length,0);
}));

test('reentrant create activation shares the current busy boundary without starting a second policy',async()=>fixture(async f=>{
 const held=deferred();f.respond(call=>call.body?held.promise:Promise.resolve({policies:[]}));
 await f.change('Policy name','One deliberate request');const callback=f.button('Authorize this bounded input').onClick;let first,second;
 await act(async()=>{first=callback();second=callback();});
 assert.equal(f.requests.filter(call=>call.body).length,1);
 held.resolve({id:'one-policy'});await act(async()=>Promise.all([first,second]));
 assert.equal(f.authorizations.filter(value=>value.policyId==='one-policy').length,1);
}));

test('workspace inventory is stable across prepared-input changes without becoming authorization for the new input',async()=>fixture(async f=>{
 const held=deferred();f.respond(()=>held.promise);let pending;
 await act(async()=>{pending=f.button('Refresh policy status').onClick();});
 const reads=f.requests.length;
 await f.render({input:{sequence:'TGCA'}});
 await f.render({consentGranted:false});await f.render({consentGranted:true});
 await f.render({mutationsAllowed:false});await f.render({mutationsAllowed:true});
 assert.equal(f.requests.length,reads,'input, consent and mutation permission changes do not refetch workspace metadata');
 held.resolve({policies:[{id:'original-input-policy',name:'CURRENT WORKSPACE INVENTORY',action:'optimization',provider:'local-optimizer',enabled:true,inputHash:'a'.repeat(64),expiresAt:Date.now()+10000,maxRuns:1}]});
 await act(async()=>pending);
 assert.match(f.text(),/CURRENT WORKSPACE INVENTORY/,'same authorized workspace inventory may complete across an input change');
 const select=[...nodes].find(node=>node.tag==='select');
 assert.doesNotMatch(text(select.props.children),/CURRENT WORKSPACE INVENTORY/,'old input policy cannot authorize the new digest');
 assert.equal(f.authorizations.some(value=>value.trigger==='policy'),false);
 assert.equal(f.requests.filter(call=>call.body).length,0);
}));

test('workspace action and provider replacement retire old inventory and literal refresh callbacks',async()=>{
 for(const patch of [{workspaceId:'replacement-work'},{action:'research'},{provider:'replacement-provider'}])await fixture(async f=>{
  const held=deferred();f.respond(()=>held.promise);
  const stale=f.button('Refresh policy status').onClick;let pending;
  await act(async()=>{pending=stale();});
  f.respond(()=>Promise.resolve({policies:[]}));await f.render(patch);
  const reads=f.requests.length;await act(async()=>stale());assert.equal(f.requests.length,reads,'retired literal callback cannot read its old private inventory');
  held.resolve({policies:[{id:'retired-inventory',name:'RETIRED INVENTORY',action:'optimization',provider:'local-optimizer',inputHash:'a'.repeat(64),enabled:true,expiresAt:Date.now()+60000,maxRuns:1}]});
  await act(async()=>pending);assert.doesNotMatch(f.text(),/RETIRED INVENTORY/);
  assert.equal(f.requests.filter(call=>call.body).length,0);assert.deepEqual(f.errors,[]);
 });
});

test('choosing automatic before consent survives grant but never dispatches until a new explicit Arm',async()=>fixture(async f=>{
 await f.render({consentGranted:false});await f.change('Policy name','Deliberate automatic choice');
 await f.change('Automatically execute',true);
 const stale=f.button('Arm one immediate automatic run').onClick;
 assert.equal(f.button('Arm one immediate automatic run').disabled,true);
 await f.render({consentGranted:true});
 assert.equal(f.field('Automatically execute').checked,true,'granting consent must not silently discard a prepared choice');
 await act(async()=>stale());assert.equal(f.requests.filter(call=>call.body).length,0,'grant does not revive the pre-consent dispatch callback');
 assert.equal(f.button('Arm one immediate automatic run').disabled,false);
 await f.click('Arm one immediate automatic run');
 const posts=f.requests.filter(call=>call.body);assert.equal(posts.length,1);assert.equal(posts[0].body.mode,'automatic-exact-once');assert.equal(posts[0].body.consent,true);
}));

test('revoking consent clears automatic preparation and old Arm cannot revive across consent ABA',async()=>fixture(async f=>{
 await f.change('Policy name','Revoke automatic preparation');await f.change('Automatically execute',true);
 const stale=f.button('Arm one immediate automatic run').onClick;
 await f.render({consentGranted:false});assert.equal(f.field('Automatically execute').checked,false);
 await f.render({consentGranted:true});assert.equal(f.field('Automatically execute').checked,false);
 await act(async()=>stale());assert.equal(f.requests.filter(call=>call.body).length,0);
}));
