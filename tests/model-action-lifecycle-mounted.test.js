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

const require=createRequire(import.meta.url);
let serial=0;
async function fixture(run,{obsolete=false,task=null,modelStatus='training'}={}){
  const keys=['window','localStorage','IS_REACT_ACT_ENVIRONMENT','__modelActions'];
  const prior=Object.fromEntries(keys.map(key=>[key,globalThis[key]]));
  const storage=new Map(),posts=[],errors=[],refreshes=[];
  globalThis.window=new EventTarget();
  globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  let actor='actor-A',root,currentWork,context={};
  const work={id:'model-lifetime-'+(++serial),owner:'actor-A',members:['actor-A','actor-B'],roles:{'actor-A':'owner','actor-B':'editor'},state:{...initialState(),genome:'custom',chrom:'SIMULATED',sequence:'ACGT',reference:'ACGT'}};
  const model={id:'original-model',workspaceId:work.id,status:modelStatus};
  currentWork=work;
  const service={api:(path,body)=>{
    if(body===undefined)return Promise.resolve([]);
    let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail;});
    posts.push({actor,path,body,resolve,reject});return promise;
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
    source=source.replace('  const resultCurrency=','  globalThis.__modelActions.actions={train,pretrained:runPretrained,cancel:()=>cancelModel(monitored.models[0])};globalThis.__modelActions.snapshot={busy,pretrainedBusy,pretrainedResult,cancellingModel,cancelMessage};\n  const resultCurrency=');
    source+='\nfunction capture(type,props,...children){return {type,props,children};}export function Mounted(props){globalThis.__modelActions.tree=TrainingPanel(props);return null;}';
    const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'});
    const {Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#models-'+serial);
    const canvas={width:20,height:20};root=createRoot(canvas);
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
    const treeNodes=node=>!node||typeof node!=='object'?[]:[node,...(node.children||[]).flat(Infinity).flatMap(treeNodes)];
    const nodeText=node=>typeof node==='string'?node:!node||typeof node!=='object'?'':(node.children||[]).flat(Infinity).map(nodeText).join('');
    const render=async()=>{await act(async()=>root.render(React.createElement(Mounted,{work:currentWork,userId:actor,...context,onError:error=>errors.push(error),onCreate:()=>assert.fail('No candidate application')})));if(task)await act(async()=>{const choice=treeNodes(service.tree).find(node=>node.type==='button'&&nodeText(node)===task);assert.ok(choice,'Actual current task choice');choice.props.onClick();});};
    await act(async()=>activateWorkspaceFieldActor(actor));
    if(obsolete)for(const [key,value] of [['busy',true],['pretrainedBusy',true],['cancellingModel','old-model']]){
      workspaceFieldStore.set(workspaceFieldStore.acquire(work.id,'training',key,null),value);
      workspaceFieldStore.set(workspaceFieldStore.acquire(work.id+'-unrelated','training',key,null),value);
    }
    await render();
    const switchActor=async next=>{
      // Actual auth retirement nulls work; App's empty-work branch unmounts
      // the scientific drawer before another verified actor can open it.
      await act(async()=>{activateWorkspaceFieldActor(null);root.render(null);});
      actor=next;await act(async()=>activateWorkspaceFieldActor(next));await render();
    };
    await run({posts,errors,refreshes,readFlag:(key,unrelated=false)=>workspaceFieldStore.value(workspaceFieldStore.acquire(work.id+(unrelated?'-unrelated':''),'training',key,null)),actions:()=>service.actions,snapshot:()=>service.snapshot,switchActor,replaceWorkspace:async()=>{currentWork={...work,id:work.id+'-replacement'};await render();},replaceReplay:async()=>{context={readOnly:true,replaySnapshot:{key:'history',revision:0,at:1}};await render();},retire:()=>act(async()=>activateWorkspaceFieldActor(null)),invoke:async callback=>{let promise;await act(async()=>{promise=callback();});return {promise};},settle:async(request,value)=>act(async()=>request.resolve(value)),fail:async request=>act(async()=>request.reject(new Error('private original failure')))});
  }finally{
    if(root)await act(async()=>root.unmount());
    await act(async()=>activateWorkspaceFieldActor(null));
    for(const key of keys){if(prior[key]===undefined)delete globalThis[key];else globalThis[key]=prior[key];}
  }
}

test('committed migration retires only current workspace obsolete flight flags without submitting',()=>fixture(async f=>{
  assert.equal(f.readFlag('busy'),false);assert.equal(f.readFlag('pretrainedBusy'),false);assert.equal(f.readFlag('cancellingModel'),null);
  assert.equal(f.readFlag('busy',true),true);assert.equal(f.readFlag('pretrainedBusy',true),true);assert.equal(f.readFlag('cancellingModel',true),'old-model');
  assert.equal(f.posts.length,0);
},{obsolete:true}));

for(const action of ['train','pretrained','cancel']){
  const actionFixture=run=>fixture(run,{task:action==='pretrained'?'Use pretrained':'Train',modelStatus:action==='cancel'?'training':'complete'});
  for(const retirement of ['replacement','ABA','precommit revocation']){
    test(`actual Models ${action}: literal unissued callback retires on ${retirement}`,()=>actionFixture(async f=>{
      const old=f.actions()[action];
      if(retirement==='precommit revocation')await f.retire();
      else {await f.switchActor('actor-B');if(retirement==='ABA')await f.switchActor('actor-A');}
      const call=await f.invoke(old);
      const issued=f.posts.splice(0);
      for(const request of issued)await f.settle(request,{status:'cancelling',cancellation:{status:'requested'},text:'original result'});
      await call.promise;
      assert.equal(issued.length,0,'Retired unissued capability must not POST under the current actor');
    }));
  }
  test(`actual Models ${action}: current explicit action retains original payload and one POST`,()=>actionFixture(async f=>{
    const call=await f.invoke(f.actions()[action]);assert.equal(f.posts.length,1);const request=f.posts[0];
    assert.equal(request.actor,'actor-A');assert.ok(request.path.startsWith('/workspaces/'));
    if(action==='train'){assert.ok(Array.isArray(request.body.pairs));assert.equal(request.body.computation.trigger,'user');}
    if(action==='pretrained'){assert.equal(request.body.prompt,'Explain what a gene is in two sentences.');assert.equal(request.body.mode,'chat');}
    if(action==='cancel'){assert.ok(request.path.endsWith('/models/original-model/cancel'));assert.deepEqual(request.body,{});}
    await f.settle(request,{status:'cancelling',cancellation:{status:'requested'},text:'original result'});await call.promise;assert.deepEqual(f.errors,[]);
  }));
  test(`actual Models ${action}: already-issued original request is not resubmitted on actor retirement`,()=>actionFixture(async f=>{
    const call=await f.invoke(f.actions()[action]);assert.equal(f.posts.length,1);const original=f.posts[0];
    await f.switchActor('actor-B');await f.settle(original,{status:'cancelling',cancellation:{status:'requested'},text:'private original result'});await call.promise;
    assert.equal(f.posts.length,1);assert.equal(original.actor,'actor-A');assert.deepEqual(f.errors,[]);
  }));
  for(const outcome of ['success','failure'])test(`actual Models ${action}: retired held ${outcome} cannot adopt or clear replacement busy state`,()=>actionFixture(async f=>{
    const original=await f.invoke(f.actions()[action]),oldRequest=f.posts[0];
    await f.switchActor('actor-B');
    const replacement=await f.invoke(f.actions()[action]);assert.equal(f.posts.length,2);
    const before={...f.snapshot()},refreshCount=f.refreshes.length;
    if(outcome==='success')await f.settle(oldRequest,{status:'cancelled',cancellation:{status:'confirmed'},text:'private original response'});
    else await f.fail(oldRequest);
    await original.promise;
    assert.deepEqual(f.snapshot(),before,'Retired completion cannot alter replacement result, notice or busy state');
    assert.equal(f.refreshes.length,refreshCount,'Retired completion cannot refresh replacement monitor');
    assert.deepEqual(f.errors,[],'Retired private errors remain isolated');
    await f.settle(f.posts[1],{status:'cancelling',cancellation:{status:'requested'},text:'replacement response'});await replacement.promise;
    if(action==='pretrained')assert.equal(f.snapshot().pretrainedResult.text,'replacement response');
  }));
  test(`actual Models ${action}: returning original actor is not stranded by a settled retired flight`,()=>actionFixture(async f=>{
    const original=await f.invoke(f.actions()[action]),request=f.posts[0];
    await f.switchActor('actor-B');
    await f.settle(request,{status:'cancelled',cancellation:{status:'confirmed'},text:'original completed response'});await original.promise;
    await f.switchActor('actor-A');
    assert.equal(f.posts.length,1,'Returning to the original account must not automatically resubmit');
    if(action==='train')assert.equal(f.snapshot().busy,false,'Persisted training busy cannot permanently block original-account recovery');
    if(action==='pretrained')assert.equal(f.snapshot().pretrainedBusy,false);
    if(action==='cancel')assert.equal(f.snapshot().cancellingModel,null,'Retired cancellation flight cannot block original-account recovery');
    const retry=await f.invoke(f.actions()[action]);assert.equal(f.posts.length,2,'Only explicit current action issues the next request');
    if(action!=='cancel')assert.equal(f.posts[1].body.computation.requestId,request.body.computation.requestId,'Original unresolved submission identity survives actor retirement');
    const held={...f.snapshot()};assert.equal(action==='train'?held.busy:action==='pretrained'?held.pretrainedBusy:!!held.cancellingModel,true);
    await f.settle(f.posts[1],{status:'cancelling',cancellation:{status:'requested'},text:'original reconciled response'});await retry.promise;
  }));
  for(const change of ['workspace','replay'])test(`actual Models ${action}: same-instance ${change} replacement retires the local flight lock`,()=>actionFixture(async f=>{
    const original=await f.invoke(f.actions()[action]),request=f.posts[0];
    if(change==='workspace')await f.replaceWorkspace();else await f.replaceReplay();
    assert.equal(f.snapshot().busy,false);assert.equal(f.snapshot().pretrainedBusy,false);assert.equal(f.snapshot().cancellingModel,null);
    const before={...f.snapshot()},refreshCount=f.refreshes.length;
    await f.settle(request,{status:'cancelled',cancellation:{status:'confirmed'},text:'retired original response'});await original.promise;
    assert.deepEqual(f.snapshot(),before);assert.equal(f.refreshes.length,refreshCount);assert.equal(f.posts.length,1);
  }));
}
