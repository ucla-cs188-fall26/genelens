import {test,expect} from '@playwright/test';
import {realBrowserZoomContext} from './helpers/real-browser-zoom.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
async function usable(locator){
 await expect(locator).toBeVisible();
 const state=await locator.evaluate(node=>{const r=node.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);let unclipped=true;for(let p=node.parentElement;p;p=p.parentElement){const s=getComputedStyle(p),b=p.getBoundingClientRect();if(/auto|scroll|hidden|clip/.test(s.overflowY)&&(r.top<b.top+p.clientTop-1||r.bottom>b.top+p.clientTop+p.clientHeight+1))unclipped=false;}return {inside:r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,hit:node===hit||node.contains(hit),unclipped,focused:node===document.activeElement};});
 expect(state).toEqual({inside:true,hit:true,unclipped:true,focused:true});return state;
}
for(const layout of ['studio','immersive'])test(`${layout}: longest actual menu at real 200% browser zoom retains first/tail actions and owned Escape`,async({},testInfo)=>{
 const {context,page,zoom,set200,mark,progress}=await realBrowserZoomContext(testInfo),baseURL=testInfo.project.use.baseURL,errors=[],jobs=[],writes=[],receipt={layout,zoom:null,menus:[],checks:[]};
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&(/\/api\/(optimize|research|models)\//.test(path)))jobs.push(path);if(request.method()==='POST'&&/\/events$/.test(path))writes.push(path);});
 try{
  await mark('authenticate-and-create:before');
  const {user}=await json(await context.request.post(baseURL+'/api/auth/guest',{data:{}}));let work=await json(await context.request.post(baseURL+'/api/workspaces',{data:{name:'MENU16 real browser zoom'}}));
  work=(await json(await context.request.post(baseURL+'/api/workspaces/'+work.id+'/events',{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-menu-zoom',start:0,sequence:'AACCGGTTAACC',source:'SIMULATED',tracks:[]}}}))).workspace;
  await context.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:user.id,id:work.id,layout});
  await mark('navigate-app:before');await page.goto(baseURL+'/');await mark('navigate-app:after');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await mark('app-layout-confirmed');const canvas=page.locator('.scene canvas').first();await mark('canvas-ready:before');await expect(canvas).toHaveAttribute('data-interaction-ready','true');const original=await canvas.elementHandle();writes.length=0;await mark('canvas-ready:after');
  await mark('set200:before');receipt.zoom=await set200();await mark('set200:after',{factor:receipt.zoom.factor});expect(receipt.zoom.geometry.visualScale).toBe(1);expect(Number(receipt.zoom.geometry.rootZoom)).toBe(1);expect(Number(receipt.zoom.geometry.bodyZoom)).toBe(1);
  const opener=()=>page.getByRole('button',{name:'Workspace menu',exact:true}),dialog=()=>page.getByRole('dialog',{name:'Workspace menu',exact:true});
  const openLongest=async()=>{
   await mark('workspace-menu-open:before');await opener().click();await expect(dialog()).toBeVisible();await mark('workspace-menu-open:after');
   const counts=await dialog().locator('.studio-menubar details.studio-menu').evaluateAll(nodes=>nodes.map(node=>({label:node.querySelector(':scope > summary').textContent.trim(),count:node.querySelectorAll(':scope > .studio-popover button').length})));
   receipt.menus=counts;await mark('menu-counts',counts);const longest=counts.reduce((best,row)=>row.count>best.count?row:best);expect(longest.label).toBe('View');
   const menu=dialog().locator('details.studio-menu').filter({has:page.locator('summary').filter({hasText:/^View$/})}),summary=menu.locator(':scope > summary'),group=menu.getByRole('group',{name:'View menu',exact:true});await mark('longest-summary-open:before');await summary.focus();await page.keyboard.press('Enter');await expect(group).toBeVisible();await mark('longest-summary-open:after');return {menu,summary,group,count:longest.count};
  };
  await mark('first-action:before');let current=await openLongest();await page.keyboard.press('Tab');const first=current.group.getByRole('button').first();receipt.checks.push({first:await usable(first)});await expect(first).toHaveText('Studio layout');await page.keyboard.press('Enter');await expect(page.locator('.app')).toHaveAttribute('data-layout','studio');await expect(current.group).toBeHidden();
  await mark('first-action:after');if(await dialog().isVisible())await dialog().getByRole('button',{name:'Close dialog',exact:true}).click();
  if(layout==='immersive'){await invokeWorkspaceCommand(page,'Switch to Immersive');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);}
  await mark('tail-traversal:before');current=await openLongest();await page.keyboard.press('Tab');for(let i=1;i<current.count;i++)await page.keyboard.press('Tab');const tail=current.group.getByRole('button').last();receipt.checks.push({tail:await usable(tail)});await expect(tail).toHaveText('Workspace save and synchronization status');
  await mark('nested-escape:before');await page.keyboard.press('Escape');await expect(current.group).toBeHidden();await expect(current.summary).toBeFocused();await expect(dialog()).toBeVisible();await page.keyboard.press('Escape');await expect(dialog()).toHaveCount(0);await expect(opener()).toBeFocused();await mark('nested-escape:after');
  await mark('tail-traversal:before');current=await openLongest();await page.keyboard.press('Tab');for(let i=1;i<current.count;i++)await page.keyboard.press('Tab');await usable(current.group.getByRole('button').last());await page.keyboard.press('Enter');const status=page.getByRole('dialog',{name:'Workspace save and synchronization status',exact:true});await expect(status).toBeVisible();await status.getByRole('button',{name:'Close dialog',exact:true}).click();
  await mark('tail-action:after');expect((await zoom()).factor).toBe(2);expect(await canvas.evaluate((node,prior)=>node===prior&&node.isConnected,original)).toBe(true);expect(errors).toEqual([]);expect(jobs).toEqual([]);expect(writes).toEqual([]);await original.dispose();await mark('all-menu-checks-passed');
 }finally{
  try{receipt.stage=progress.stage;receipt.progress=progress;receipt.errors=errors;receipt.jobs=jobs;receipt.writes=writes;await testInfo.attach('real-browser-zoom-receipt',{body:JSON.stringify(receipt),contentType:'application/json'});await testInfo.attach('real-browser-zoom-final',{body:await page.screenshot({path:testInfo.outputPath('real-browser-zoom-final.png')}),contentType:'image/png'});}finally{await context.close();}
 }
});
