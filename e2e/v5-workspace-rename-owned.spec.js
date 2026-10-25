import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

const terminal=new WeakMap();
test.afterEach(async({page},testInfo)=>{const read=terminal.get(page);if(read)await testInfo.attach('rename-terminal-ledger',{body:JSON.stringify(read()),contentType:'application/json'});});

async function fixture(page,layout,{uncertain=false}={}){
 const user={id:'SIMULATED-rename-'+layout,name:'SIMULATED Rename actor',guest:false};
 let state=applyAction(initialState(),{id:'SIMULATED-load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-rename',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED'}});
 state=applyAction(state,{id:'SIMULATED-initial-name',type:'rename',payload:{name:'SIMULATED original workspace'}});
 state=applyAction(state,{id:'SIMULATED-selection',type:'selection',payload:{start:100,end:108,name:'SIMULATED retained selection'}});
 state=applyAction(state,{id:'SIMULATED-view',type:'view',payload:{center:120,span:200,sceneLevel:'sequence',dockOpen:false,camera:null,strand:'+'}});
 let work={id:'SIMULATED-rename-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},initial:state,state,revision:0,events:[]};
 const original=structuredClone(work),writes=[],errors=[],unknown=[];let overflow=false,releaseFirst,arrivals=0;
 const first=new Promise(resolve=>{releaseFirst=resolve;});
 const keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};
 terminal.set(page,()=>({writes,errors,unknown,overflow,revision:work.revision,eventIds:work.events.map(event=>event.id)}));
 page.on('pageerror',error=>keep(errors,{message:error.message.slice(0,2000),stack:String(error.stack||'').slice(0,4000)}));
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:work.id,layout});
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){
   const raw=request.postData()||'';if(Buffer.byteLength(raw)>8192)overflow=true;
   keep(writes,{path,method:request.method(),body:raw.slice(0,8192)});
   let body;try{body=JSON.parse(raw);}catch{}
   if(path!==`/api/workspaces/${work.id}/events`||request.method()!=='POST'||body?.type!=='rename'||typeof body.id!=='string'||typeof body.payload?.name!=='string'||Object.keys(body.payload).join(',')!=='name')return route.fulfill({status:400,json:{error:'Undeclared Rename mutation'}});
   arrivals++;if(arrivals===1){await first;if(uncertain)return route.abort('failed');}
   if(body.revision!==work.revision)return route.fulfill({status:409,json:{error:'Unexpected Rename revision'}});
   const event={id:body.id,revision:work.revision+1,type:'rename',payload:body.payload,userId:user.id,userName:user.name,time:'2026-10-24T00:00:00.000Z'};
   work={...work,state:applyAction(work.state,event),revision:event.revision,events:[...work.events,event]};
   return route.fulfill({json:{event,revision:work.revision}});
  }
  let value;if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared Rename read'}});}return route.fulfill({json:value});
 });
 async function open(){
  const search=page.getByRole('combobox',{name:'Search genome',exact:true});await search.focus();await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill('Rename workspace');
  await palette.getByRole('button',{name:'Rename workspace',exact:true}).click();await expect(palette).toHaveCount(0);
  const dialog=page.getByRole('dialog',{name:'Rename workspace',exact:true});await expect(dialog).toBeVisible();await expect(dialog).toContainText(work.id);return dialog;
 }
 const journal=()=>page.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith('biolens.recovery.v1:')).map(key=>JSON.parse(localStorage.getItem(key))));
 const check=()=>{expect(errors).toEqual([]);expect(unknown).toEqual([]);expect(overflow).toBe(false);const expected={...original.state,name:work.state.name};expect(work.state).toEqual(expected);};
 return {open,journal,writes,releaseFirst,check,get work(){return work;},original};
}

for(const layout of ['studio','immersive']){
 test(`${layout}: original Rename pending save cannot close or overwrite reopened newer preparation`,async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:1000});const f=await fixture(page,layout);
  try{
   await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
   let dialog=await f.open();expect(f.writes).toEqual([]);await expect(dialog).toContainText('SIMULATED original workspace');
   let input=dialog.getByRole('textbox',{name:'Workspace name',exact:true});await input.fill('First submitted');await dialog.getByRole('button',{name:'Save name',exact:true}).click();await expect.poll(()=>f.writes.length).toBe(1);
   await expect(dialog.getByRole('button',{name:'Save name',exact:true})).toBeDisabled();await expect(dialog).toContainText('Saving submitted name');const same=await input.elementHandle();await input.fill('Newer draft');expect(await input.evaluate((node,prior)=>node===prior,same)).toBe(true);
   await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(dialog).toHaveCount(0);dialog=await f.open();input=dialog.getByRole('textbox',{name:'Workspace name',exact:true});await expect(input).toHaveValue('Newer draft');await expect(dialog.getByRole('button',{name:'Save name',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(1);
   await testInfo.attach('rename-new-opening-pending',{body:await page.screenshot({path:testInfo.outputPath('rename-new-opening-pending.png')}),contentType:'image/png'});
   f.releaseFirst();await expect(dialog.getByRole('button',{name:'Save name',exact:true})).toBeEnabled();await expect(input).toHaveValue('Newer draft');await expect(dialog).not.toContainText('Workspace name saved.');await expect(dialog).not.toContainText('Submitted name saved.');await expect.poll(()=>f.journal().then(rows=>rows.length)).toBe(0);
   await dialog.getByRole('button',{name:'Save name',exact:true}).click();await expect(dialog).toHaveCount(0);await expect.poll(()=>f.writes.length).toBe(2);await expect.poll(()=>f.work.revision).toBe(2);
   const bodies=f.writes.map(row=>JSON.parse(row.body));expect(bodies.map(row=>({type:row.type,payload:row.payload,revision:row.revision,compact:row.compact}))).toEqual([{type:'rename',payload:{name:'First submitted'},revision:0,compact:true},{type:'rename',payload:{name:'Newer draft'},revision:1,compact:true}]);expect(bodies[0].id).not.toBe(bodies[1].id);expect(f.work.events.map(event=>event.id)).toEqual(bodies.map(row=>row.id));expect(f.work.state.name).toBe('Newer draft');f.check();
  }finally{f.releaseFirst();}
 });
 test(`${layout}: uncertain original Rename keeps its exact recovery operation and denies blind repetition`,async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:1000});const f=await fixture(page,layout,{uncertain:true});
  try{
   await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
   let dialog=await f.open();const input=dialog.getByRole('textbox',{name:'Workspace name',exact:true});await input.fill('Uncertain submitted');await dialog.getByRole('button',{name:'Save name',exact:true}).click();await expect.poll(()=>f.writes.length).toBe(1);const body=JSON.parse(f.writes[0].body);
   f.releaseFirst();await expect(dialog).toContainText('unresolved original operation');await expect(dialog.getByRole('button',{name:'Save name',exact:true})).toBeDisabled();await expect(input).toHaveValue('Uncertain submitted');
   const rows=await f.journal();expect(rows).toHaveLength(1);expect(rows[0].request).toMatchObject({id:body.id,type:'rename',payload:{name:'Uncertain submitted'},workspaceId:f.work.id});
   await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();dialog=await f.open();await expect(dialog.getByRole('textbox',{name:'Workspace name',exact:true})).toHaveValue('Uncertain submitted');await expect(dialog.getByRole('button',{name:'Save name',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(1);expect(await f.journal()).toEqual(rows);expect(f.work).toEqual(f.original);f.check();
   await testInfo.attach('rename-original-recovery',{body:await page.screenshot({path:testInfo.outputPath('rename-original-recovery.png')}),contentType:'image/png'});
  }finally{f.releaseFirst();}
 });
}
