import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState} from '../shared/model.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';
import {readGenerationSubmissions} from '../shared/generation-submission.js';

const require=createRequire(import.meta.url);
let serial=0;
async function fixture(run,{initial=1.2}={}){
  const keys=['window','localStorage','IS_REACT_ACT_ENVIRONMENT','__modelActions'];
  const prior=Object.fromEntries(keys.map(key=>[key,globalThis[key]]));
  const priorNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator'),tails=new Map();
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request(name,callback){const previous=tails.get(name)||Promise.resolve(),next=previous.catch(()=>{}).then(()=>callback({name,mode:'exclusive'}));tails.set(name,next);return next.finally(()=>{if(tails.get(name)===next)tails.delete(name);});}}}});
  const storage=new Map(),posts=[],errors=[],refreshes=[];
  globalThis.window=new EventTarget();
  globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  let actor='actor-A',root,currentWork,context={},postBoundary;
  const work={id:'model-lifetime-'+(++serial),owner:'actor-A',members:['actor-A','actor-B'],roles:{'actor-A':'owner','actor-B':'editor'},state:{...initialState(),genome:'custom',chrom:'SIMULATED',sequence:'ACGT',reference:'ACGT'}};
  const model={id:'original-model',workspaceId:work.id,status:'complete'};
  currentWork=work;
  const service={api:(path,body)=>{
    if(body===undefined)return Promise.resolve([]);
    let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail;});
    posts.push({actor,path,body,resolve,reject});postBoundary?.();return promise;
  },download(){},useWorkspaceJobs:()=>({models:[model],computations:[]}),workspaceJobs:{ensure(){},async refresh(id){refreshes.push({actor,id});}}};
  globalThis.__modelActions=service;
  try{
    const url=new URL('../src/TrainingPanel.jsx',import.meta.url);
    let source=await readFile(url,'utf8');
    source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
      if(path.endsWith('.jsx'))return `const ${binding}=()=>null;`;
      if(path==='./api.js')return 'const {api,download}=globalThis.__modelActions;';
      if(path==='./use-workspace-jobs.js')return 'const {useWorkspaceJobs,workspaceJobs}=globalThis.__modelActions;';
      return `import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`;
    });
    // Capture literal real component closures; field, permission and submission
    // hooks remain actual. Child leaves are not needed to issue these actions.
    assert.ok(source.includes('  const resultCurrency='));
    source=source.replace('  const resultCurrency=','  globalThis.__modelActions.actions={generate};globalThis.__modelActions.snapshot={temperature,generationInput};\n  const resultCurrency=');
    source+='\nfunction capture(type,props,...children){return {type,props,children};}export function Mounted(props){globalThis.__modelActions.tree=TrainingPanel(props);return null;}';
    const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'});
    const {Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#models-'+serial);
    const canvas={width:20,height:20};root=createRoot(canvas);
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
    const render=async()=>{await act(async()=>root.render(React.createElement(Mounted,{work:currentWork,userId:actor,...context,onError:error=>errors.push(error),onCreate:()=>assert.fail('No candidate application')})));await act(async()=>descendants(service.tree).find(node=>node.type==='button'&&text(node).trim()==='Generate').props.onClick());};
    await act(async()=>activateWorkspaceFieldActor(actor));
    workspaceFieldStore.set(workspaceFieldStore.acquire(work.id,'training','temperature',0),initial);
    await render();
    const switchActor=async next=>{
      // Actual auth retirement nulls work; App's empty-work branch unmounts
      // the scientific drawer before another verified actor can open it.
      await act(async()=>{activateWorkspaceFieldActor(null);root.render(null);});
      actor=next;await act(async()=>activateWorkspaceFieldActor(next));await render();
    };
    await run({posts,errors,refreshes,tree:()=>service.tree,journal:()=>readGenerationSubmissions({userId:actor,workspaceId:currentWork.id}),actions:()=>service.actions,snapshot:()=>service.snapshot,switchActor,render,changeSource:async()=>{currentWork={...currentWork,state:{...currentWork.state,chrom:'new-source'}};await render();},retire:()=>act(async()=>activateWorkspaceFieldActor(null)),invoke:async callback=>{let promise;const issued=new Promise(resolve=>{postBoundary=resolve;});await act(async()=>{promise=callback();await Promise.race([promise,issued]);});postBoundary=null;return {promise};},settle:async(request,value)=>act(async()=>request.resolve(value))});
  }finally{
    if(root)await act(async()=>root.unmount());
    await act(async()=>activateWorkspaceFieldActor(null));
    await Promise.allSettled([...tails.values()]);
    if(priorNavigator)Object.defineProperty(globalThis,'navigator',priorNavigator);else delete globalThis.navigator;
    for(const key of keys){if(prior[key]===undefined)delete globalThis[key];else globalThis[key]=prior[key];}
  }
}

const descendants=node=>!node||typeof node!=='object'?[]:[node,...(node.children||[]).flat(Infinity).flatMap(descendants)];
const text=node=>typeof node==='string'||typeof node==='number'?String(node):!node||typeof node!=='object'?'':(node.children||[]).flat(Infinity).map(text).join(' ');
const field=f=>descendants(f.tree()).find(node=>node.props?.['aria-label']==='Generation temperature');
const change=(f,value)=>act(async()=>field(f).props.onChange({target:{value}}));
const key=(f,value,extra={})=>act(async()=>{const target={};assert.equal(typeof field(f).props.onKeyDown,'function','Native field needs an explicit owned draft commit/restore handler');field(f).props.onKeyDown({key:value,target,currentTarget:target,preventDefault(){},...extra});});

test('actual generation preserves empty numeric draft without changing committed scientific temperature',()=>fixture(async f=>{
  await change(f,'');assert.equal(field(f).props.value,'');assert.equal(f.snapshot().temperature,1.2);assert.equal(f.snapshot().generationInput.temperature,1.2);
  assert.ok(descendants(f.tree()).some(node=>node.props?.role==='alert'&&/temperature/i.test(text(node))));
  assert.equal(f.posts.length,0);
}));
for(const raw of ['-','1e','3','NaN'])test(`actual generation retains incomplete/invalid temperature draft ${raw}`,()=>fixture(async f=>{
  await change(f,raw);assert.equal(String(field(f).props.value),raw);assert.equal(f.snapshot().temperature,1.2);
  const button=descendants(f.tree()).find(node=>node.type==='button'&&text(node).trim()==='Generate DNA');assert.ok(button,'Existing explicit generation action');assert.equal(button.props.disabled,true);
  assert.equal(f.posts.length,0);
}));
test('actual generation Enter commits original finite in-range precision without a new step restriction',()=>fixture(async f=>{
  await change(f,'0.735');assert.equal(f.snapshot().temperature,1.2,'Typing is not implicit commit');await key(f,'Enter');
  assert.equal(f.snapshot().temperature,0.735);assert.equal(f.posts.length,0);
}));
test('actual generation Escape restores last committed numeric value without Run',()=>fixture(async f=>{
  await change(f,'');await key(f,'Escape');assert.equal(Number(field(f).props.value),1.2);assert.equal(f.snapshot().temperature,1.2);assert.equal(f.posts.length,0);
}));
test('actual generation original default zero and exact current scientific values remain intact',()=>fixture(async f=>{
  assert.equal(Number(field(f).props.value),0);assert.equal(f.snapshot().generationInput.temperature,0);assert.equal(f.posts.length,0);
  assert.equal(descendants(f.tree()).find(node=>node.type==='button'&&text(node).trim()==='Generate DNA').props.disabled,false);
},{initial:0}));
test('actual generation retired numeric writer cannot overwrite B or returning A',()=>fixture(async f=>{
  const retired=field(f).props.onChange;await f.switchActor('actor-B');const before=f.snapshot().temperature;
  await act(async()=>retired({target:{value:'0.9'}}));assert.equal(f.snapshot().temperature,before);
  await f.switchActor('actor-A');await act(async()=>retired({target:{value:'0.8'}}));assert.equal(f.snapshot().temperature,1.2);assert.equal(f.posts.length,0);
}));
for(const raw of ['', '0.735'])test(`actual retained Generate handler refuses uncommitted draft ${JSON.stringify(raw)}`,()=>fixture(async f=>{
  const retained=f.actions().generate;await change(f,raw);
  const call=await f.invoke(retained);await call.promise;assert.equal(f.posts.length,0);assert.deepEqual(f.journal(),[]);
}));
test('actual generation committed temperature flows exactly through original journal and one explicit POST',()=>fixture(async f=>{
  await change(f,'0.735');assert.equal(f.posts.length,0);assert.deepEqual(f.journal(),[]);await key(f,'Enter');
  const call=await f.invoke(f.actions().generate);assert.equal(f.posts.length,1);const request=f.posts[0],records=f.journal();
  assert.equal(request.body.temperature,0.735);assert.equal(records.length,1);assert.equal(records[0].input.temperature,0.735);assert.equal(records[0].manifest.inputs.temperature,0.735);
  assert.equal(request.body.computation.requestId,records[0].manifest.id);assert.equal(records[0].status,'dispatched');
  await f.settle(request,{status:'completed',sequence:'ACGT'});await call.promise;assert.equal(f.journal()[0].status,'acknowledged');assert.equal(f.posts.length,1);assert.deepEqual(f.errors,[]);
}));
for(const guard of [{isComposing:true},{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{defaultPrevented:true},{target:{},currentTarget:{}}])test(`actual temperature Enter honors native key ownership ${JSON.stringify(guard)}`,()=>fixture(async f=>{
  await change(f,'0.735');await key(f,'Enter',guard);assert.equal(f.snapshot().temperature,1.2);assert.equal(field(f).props.value,'0.735');assert.equal(f.posts.length,0);
}));
test('actual temperature source replacement retires draft and literal old commit',()=>fixture(async f=>{
  await change(f,'0.735');const old=field(f).props.onKeyDown;await f.changeSource();assert.equal(Number(field(f).props.value),1.2);
  const target={};await act(async()=>old({key:'Enter',target,currentTarget:target,preventDefault(){}}));assert.equal(f.snapshot().temperature,1.2);assert.equal(f.posts.length,0);
}));
for(const label of ['Desired function','Trained model'])test(`actual temperature ${label} change retires prior raw draft`,()=>fixture(async f=>{
  await change(f,'0.735');const input=descendants(f.tree()).find(node=>node.props?.['aria-label']===label);assert.ok(input);
  await act(async()=>input.props.onChange({target:{value:label==='Desired function'?'new explicit desired function':'another-model'}}));
  assert.equal(Number(field(f).props.value),1.2);assert.equal(f.snapshot().temperature,1.2);assert.equal(f.posts.length,0);
}));
for(const raw of ['', '0.735'])test(`actual parent synchronous input intent blocks retained Generate before React commit ${JSON.stringify(raw)}`,()=>fixture(async f=>{
  const retained=f.actions().generate;
  const call=await f.invoke(()=>{field(f).props.onChange({target:{value:raw}});return retained();});
  // On the red implementation, release only this controlled request so the
  // zero-POST assertion fails rather than cancelling an unresolved test.
  for(const request of f.posts)await f.settle(request,{status:'completed',sequence:'ACGT'});
  await call.promise;assert.equal(f.posts.length,0);assert.deepEqual(f.journal(),[]);
}));
