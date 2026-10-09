import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';

// Real authentication, documents, events and collaboration sockets. Only the
// motif solver is delayed/replaced: these tests certify UI ownership, not motif
// science. Manual runs remain exportable history; unlike automatic workers,
// an older explicitly requested run must not be discarded on a revision change.
const dna='GAATTC'+'ACGT'.repeat(22);
function observe(page){
  const sockets=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('websocket',socket=>{
    const entry={url:socket.url(),closed:false,frames:0};sockets.push(entry);
    socket.on('close',()=>{entry.closed=true;});socket.on('framereceived',()=>entry.frames++);
  });
  return {sockets,errors};
}
async function layout(page,name){await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name,exact:true}).click();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',name.toLowerCase());}
async function select(page,id){
  const control=page.getByRole('combobox',{name:'Select workspace',exact:true});
  if(!await control.isVisible())await page.getByRole('button',{name:'Toggle navigation',exact:true}).click();
  await control.selectOption(id);await expect(control).toHaveValue(id);
}
async function connected(observation,id){await expect.poll(()=>observation.sockets.filter(item=>!item.closed&&new URL(item.url).searchParams.get('workspace')===id&&item.frames>0).length).toBe(1);}
async function prepare(page,sequence,pattern){
  await page.getByRole('button',{name:'Optimization studio',exact:true}).click();
  await page.getByRole('button',{name:'Motif detection',exact:true}).click();
  await page.locator('#solver-input').fill(JSON.stringify({sequence,pattern}));
  const run=page.getByRole('button',{name:'Run optimization',exact:true});await run.focus();await page.keyboard.press('Enter');
}
async function exported(page){const pending=page.waitForEvent('download');const button=page.getByRole('button',{name:'Export solution',exact:true});await button.focus();await page.keyboard.press('Enter');return JSON.parse(await fs.readFile(await (await pending).path(),'utf8'));}
async function fixture(page){
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();
  const read=async id=>(await page.request.get(`/api/workspaces/${id}`)).json();
  async function create(name,sequence){
    const work=await (await page.request.post('/api/workspaces',{data:{name}})).json();
    for(const [type,payload] of [['load',{genome:'custom',chrom:name,start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:47,span:72,sceneLevel:'sequence',dockOpen:true,camera:null}]]){
      const current=await read(work.id),response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();
    }
    return work.id;
  }
  const a=await create('ownership-A',dna),b=await create('ownership-B','T'.repeat(dna.length));
  await page.context().addInitScript(id=>{localStorage.setItem('biolens:hints-dismissed','1');const key='biolens:layout:'+id;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({layout:'studio',arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},user.id);
  const pending=[],scientific=[],unexpected=[];
  page.context().on('request',request=>{if(request.method()==='POST'&&/\/api\/(?:optimize\/|workspaces\/[^/]+\/(?:research\/|train$|generate$|alphafold\/(?:jobs|similarity)$))/.test(new URL(request.url()).pathname))scientific.push(request.url());});
  await page.context().route('**/api/optimize/*',async route=>{
    const request=route.request(),path=new URL(request.url()).pathname,body=request.postDataJSON();
    if(path!=='/api/optimize/motif'||request.method()!=='POST'||![dna,'GACTTC'+dna.slice(6)].includes(body.sequence)||!['GAATTC','GACTTC'].includes(body.pattern)){
      unexpected.push({path,body});await route.fulfill({status:400,json:{error:'Unexpected scientific fixture request'}});return;
    }
    let release;const gate=new Promise(resolve=>{release=resolve;});
    const item={body,release,marker:`explicit-run-${pending.length+1}`};pending.push(item);await gate;
    await route.fulfill({json:{status:'completed',feasible:true,pattern:body.pattern,hits:[{start:0,end:6,strand:'+',sequence:body.pattern}],solver:'Delayed ownership fixture',marker:item.marker}});
  });
  const observation=observe(page);await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await select(page,a);await connected(observation,a);
  return {a,b,read,pending,scientific,unexpected,observation,releaseAll:()=>pending.forEach(item=>item.release())};
}
const analyses=work=>work.events.filter(event=>event.type==='analysis');
function verifyEvent(event,request,sequence,workspaceId){
  expect(event.payload.manifest).toMatchObject({id:request.body.computation.requestId,workspaceId,status:'completed',trigger:'explicit-user-action',source:{sequence},inputs:{sequence,pattern:request.body.pattern}});
  expect(event.payload.result.marker).toBe(request.marker);
}

for(const mode of ['Studio','Immersive']){
  test(`${mode}: late manual completion belongs to A after switching to B; layouts do not duplicate collaboration`,async({page})=>{
    const f=await fixture(page);
    try{
      await layout(page,mode);await prepare(page,dna,'GAATTC');await expect.poll(()=>f.pending.length).toBe(1);
      expect(f.pending[0].body.computation.workspaceId).toBe(f.a);
      await select(page,f.b);await connected(f.observation,f.b);
      await expect.poll(()=>f.observation.sockets.filter(item=>!item.closed&&new URL(item.url).searchParams.get('workspace')===f.a).length).toBe(0);
      const sockets=f.observation.sockets.length;
      await layout(page,mode==='Studio'?'Immersive':'Studio');await layout(page,mode);
      expect(f.observation.sockets.length).toBe(sockets);
      f.pending[0].release();await expect.poll(async()=>analyses(await f.read(f.a)).length).toBe(1);
      const a=await f.read(f.a),b=await f.read(f.b);verifyEvent(analyses(a)[0],f.pending[0],dna,f.a);
      expect(analyses(b)).toEqual([]);expect(b.state.sequence).toBe('T'.repeat(dna.length));expect(a.state.sequence).toBe(dna);
      await expect(page.getByRole('combobox',{name:'Select workspace',exact:true})).toHaveValue(f.b);
      expect(f.scientific).toHaveLength(1);expect(f.pending).toHaveLength(1);expect(f.unexpected).toEqual([]);expect(f.observation.errors).toEqual([]);
    }finally{f.releaseAll();}
  });

  test(`${mode}: reordered explicit runs retain two immutable revisions without replacing the newer inspected result`,async({page})=>{
    const f=await fixture(page);let second;
    try{
      await layout(page,mode);await prepare(page,dna,'GAATTC');await expect.poll(()=>f.pending.length).toBe(1);
      const oldRevision=(await f.read(f.a)).state.sequenceRevision.id;
      await page.getByRole('button',{name:'Close tool panel',exact:true}).click();
      const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});if(!await editor.isVisible())await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();
      const edited='GACTTC'+dna.slice(6);await editor.fill(edited);await expect.poll(async()=>(await f.read(f.a)).state.sequence).toBe(edited);
      const newRevision=(await f.read(f.a)).state.sequenceRevision.id;expect(newRevision).not.toBe(oldRevision);
      // Independent collaborator page permits a second deliberate run; one busy
      // panel correctly forbids overlapping submissions, so do not bypass it.
      second=await page.context().newPage();const other=observe(second);await second.goto('/');await expect(second.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await select(second,f.a);await connected(other,f.a);await layout(second,mode);
      await prepare(second,edited,'GACTTC');await expect.poll(()=>f.pending.length).toBe(2);
      expect(f.pending[0].body.computation.requestId).not.toBe(f.pending[1].body.computation.requestId);
      f.pending[1].release();await expect.poll(async()=>analyses(await f.read(f.a)).length).toBe(1);
      f.pending[0].release();await expect.poll(async()=>analyses(await f.read(f.a)).length).toBe(2);
      const final=await f.read(f.a),events=analyses(final);verifyEvent(events[0],f.pending[1],edited,f.a);verifyEvent(events[1],f.pending[0],dna,f.a);
      expect(events.map(event=>event.payload.manifest.source.revision)).toEqual([newRevision,oldRevision]);expect(final.state.sequence).toBe(edited);expect(analyses(await f.read(f.b))).toEqual([]);
      const output=await exported(second);expect(output.manifest.id).toBe(f.pending[1].body.computation.requestId);expect(output.input).toEqual({sequence:edited,pattern:'GACTTC'});expect(output.result.marker).toBe(f.pending[1].marker);
      const sockets=other.sockets.length;await layout(second,mode==='Studio'?'Immersive':'Studio');await layout(second,mode);expect(other.sockets.length).toBe(sockets);
      expect(f.scientific).toHaveLength(2);expect(f.unexpected).toEqual([]);expect(f.observation.errors).toEqual([]);expect(other.errors).toEqual([]);
    }finally{f.releaseAll();if(second)await second.close();}
  });
}
