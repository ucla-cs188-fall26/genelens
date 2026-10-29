import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {openExactPrecision} from './helpers/exact-precision.js';
import {test,expect} from '@playwright/test';

async function setup(page,layout){
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:`Late pin ${layout}`}})).json();
 for(const [type,payload] of [['load',{genome:'custom',chrom:'late-pin',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED',tracks:[]}],['view',{center:105,span:36,sceneLevel:'sequence',dockOpen:false,camera:{position:[0,0,28],target:[0,0,0]}}]]){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok()).toBeTruthy();work=(await response.json()).workspace;
 }
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:v2:${encodeURIComponent(user)}:${encodeURIComponent(id)}`,JSON.stringify({schema:'biolens-workspace-layout/2',actorId:user,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
 await page.goto('/');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
 await invokeWorkspaceCommand(page,'Pin between bases');
 const tools=page.getByRole('region',{name:'Exact genomic tools',exact:true});await tools.getByRole('spinbutton',{name:'Pin boundary',exact:true}).fill('105');await tools.getByRole('textbox',{name:'Genomic annotation text',exact:true}).fill('Original saved pin');
 let release,saved=false,requests=0;const gate=new Promise(resolve=>{release=resolve;});
 await page.route(`**/api/workspaces/${work.id}/events`,async route=>{
  if(route.request().method()!=='POST'||route.request().postDataJSON()?.type!=='annotation')return route.continue();
  requests++;const response=await route.fetch();expect(response.ok()).toBeTruthy();saved=true;await gate;await route.fulfill({response});
 });
 return {canvas,tools,work,release,ready:()=>saved,requests:()=>requests,read:async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json()};
}
async function releaseAndSettle(page,f){
 const response=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith(`/api/workspaces/${f.work.id}/events`)&&r.request().postDataJSON()?.type==='annotation');
 f.release();await(await response).finished();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
for(const layout of ['studio','immersive']){
 test(`${layout}: durable numeric pin ACK cannot replace a newer exact range`,async({page})=>{
  const f=await setup(page,layout);
  try{
   await f.tools.getByRole('button',{name:'Place pin',exact:true}).click();await expect.poll(f.ready).toBe(true);
   await invokeWorkspaceCommand(page,'Select DNA in 3D');
   await openExactPrecision(page);
   const first=f.tools.getByRole('spinbutton',{name:'Selection first base',exact:true}),last=f.tools.getByRole('spinbutton',{name:'Selection last base',exact:true});
   await first.fill('181');await last.fill('184');await f.tools.getByRole('button',{name:'Select exact interval',exact:true}).click();await expect(first).toHaveValue('181');await expect(last).toHaveValue('184');
   await releaseAndSettle(page,f);await expect(first).toHaveValue('181');await expect(last).toHaveValue('184');await expect(page.getByRole('textbox',{name:'Edit anchored annotation text',exact:true})).toHaveCount(0);
   const saved=await f.read();expect(f.requests()).toBe(1);expect(saved.state.annotations).toHaveLength(1);expect(saved.state.annotations[0]).toMatchObject({start:105,end:105,label:'Original saved pin'});expect(saved.state.sequence).toBe('ACGT'.repeat(60));expect(saved.events.filter(e=>e.type==='edit')).toHaveLength(0);
  }finally{f.release();}
 });
 test(`${layout}: durable canvas pin ACK cannot steal a newer connected search focus`,async({page})=>{
  const f=await setup(page,layout);
  try{
   let point;await expect.poll(async()=>{
    point=await f.canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const p=detail.snapshot?.projected,rect=node.getBoundingClientRect();if(!p)return null;const x=rect.left+(p[0]+1)*rect.width/2,y=rect.top+(1-p[1])*rect.height/2;return {x,y,inside:Math.abs(p[0])<1&&Math.abs(p[1])<1,canvasHit:document.elementFromPoint(x,y)===node,settled:Math.abs(detail.snapshot.aspect-rect.width/rect.height)<1e-6};});return !!point?.inside&&point.canvasHit&&point.settled;
   }).toBe(true);
   await page.mouse.click(point.x,point.y);await expect.poll(f.ready).toBe(true);
   const search=page.getByRole('combobox',{name:'Search genome',exact:true});await search.click();await expect(search).toBeFocused();
   await releaseAndSettle(page,f);await expect(search).toBeFocused();await expect(page.getByRole('textbox',{name:'Edit anchored annotation text',exact:true})).toHaveCount(0);
   const saved=await f.read();expect(f.requests()).toBe(1);expect(saved.state.annotations).toHaveLength(1);expect(saved.state.annotations[0]).toMatchObject({start:105,end:105,label:'Original saved pin'});expect(saved.state.sequence).toBe('ACGT'.repeat(60));expect(saved.events.filter(e=>e.type==='edit')).toHaveLength(0);
  }finally{f.release();}
 });
}
