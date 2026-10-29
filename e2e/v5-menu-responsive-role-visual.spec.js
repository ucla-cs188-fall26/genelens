import {test as base,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const test=base.extend({actors:[async({playwright},use,workerInfo)=>{
 const baseURL=workerInfo.project.use.baseURL,ownerRequest=await playwright.request.newContext({baseURL}),viewerRequest=await playwright.request.newContext({baseURL});
 try{const authenticate=async request=>{const {user}=await json(await request.post('/api/auth/guest',{data:{}}));return {user,cookies:(await request.storageState()).cookies};};const owner=await authenticate(ownerRequest),viewer=await authenticate(viewerRequest);expect(owner.user.id).not.toBe(viewer.user.id);await use({owner,viewer,ownerRequest});}finally{await viewerRequest.dispose();await ownerRequest.dispose();}
},{scope:'worker'}]});
const scenarios=[
 {name:'narrow dark viewer menu',width:390,height:640,viewer:true,light:false,route:'menu'},
 {name:'short light owner View menu',width:760,height:480,viewer:false,light:true,route:'view'},
 {name:'narrow light viewer palette',width:390,height:640,viewer:true,light:true,route:'palette'},
];
const viewCommands=['layout.studio','layout.immersive','commands.open','layout.arrange','view.frame','view.tool.orbit','view.head-on','view.properties','view.dock.toggle','view.collection','view.reverse','view.theme','view.motion','view.conventional','layout.reset-immersive','view.features','view.scene-controls','workspace.status'];

async function tabTo(page,target,maximum=64){
 for(let step=0;step<maximum;step++){if(await target.evaluate(element=>element===element.ownerDocument.activeElement))return;await page.keyboard.press('Tab');}
 await expect(target).toBeFocused();
}
async function operableTarget(target,viewport,{primary=true}={}){
 await expect(target).toBeVisible();const state=await target.evaluate(element=>{const r=element.getBoundingClientRect(),style=getComputedStyle(element),hit=element.ownerDocument.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {x:r.x,y:r.y,width:r.width,height:r.height,font:Number.parseFloat(style.fontSize),hit:!!hit&&(element===hit||element.contains(hit)),outline:style.outlineStyle,outlineWidth:Number.parseFloat(style.outlineWidth)};});
 expect(state.width).toBeGreaterThanOrEqual(44);expect(state.height).toBeGreaterThanOrEqual(44);if(primary)expect(state.font).toBeGreaterThanOrEqual(14);expect(state.x).toBeGreaterThanOrEqual(0);expect(state.y).toBeGreaterThanOrEqual(0);expect(state.x+state.width).toBeLessThanOrEqual(viewport.width+1);expect(state.y+state.height).toBeLessThanOrEqual(viewport.height+1);expect(state.hit).toBe(true);return state;
}
async function focusedTarget(page,target,viewport){await tabTo(page,target);await expect(target).toBeFocused();const state=await operableTarget(target,viewport);expect(state.outline).not.toBe('none');expect(state.outlineWidth).toBeGreaterThanOrEqual(2);}

for(const layout of ['studio','immersive'])for(const scenario of scenarios)test(`${layout}: ${scenario.name} preserves reachable commands and real role reasons`,async({page,actors},testInfo)=>{
 await page.setViewportSize({width:scenario.width,height:scenario.height});const request=actors.ownerRequest;let work=await json(await request.post('/api/workspaces',{data:{name:'SIMULATED responsive menu visual review'}}));
 work=(await json(await request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-menu-review',start:0,sequence:'ACGT'.repeat(100),source:'SIMULATED',tracks:[]}}}))).workspace;
 const actor=scenario.viewer?actors.viewer:actors.owner;await page.context().addCookies(actor.cookies);
 if(scenario.viewer){const invitation=await json(await request.post(`/api/workspaces/${work.id}/invite`,{data:{role:'viewer'}}));await json(await page.request.post('/api/join',{data:{invite:invitation.invite}}));}
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false,theme:'dark'},immersive:{dockOpen:false,theme:'dark'}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));},{actor:actor.user.id,id:work.id,layout});
 const posts=[],errors=[],captures=[];let overflow=false;page.on('request',request=>{if(request.method()==='POST'){if(posts.length>=64)overflow=true;else posts.push({path:new URL(request.url()).pathname,body:request.postDataJSON()});}});page.on('pageerror',error=>{if(errors.length>=16)overflow=true;else errors.push(error.message);});
 const capture=async name=>{const path=testInfo.outputPath(name+'.png');await page.screenshot({path});captures.push(name);await testInfo.attach(name,{path,contentType:'image/png'});};
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();await capture('initial-'+scenario.route);
  if(scenario.light){await invokeWorkspaceCommand(page,'Toggle theme');await expect(page.locator('.app')).toHaveAttribute('data-theme','light');}else await expect(page.locator('.app')).toHaveAttribute('data-theme','dark');
  const baseline=await json(await request.get(`/api/workspaces/${work.id}`));if(scenario.viewer)expect(baseline.roles[actor.user.id]).toBe('viewer');else expect(baseline.owner).toBe(actor.user.id);
  if(scenario.route==='palette'){
   await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true}),search=palette.getByRole('searchbox',{name:'Search commands',exact:true});await search.fill('Share workspace');const share=palette.getByRole('button',{name:'Share workspace',exact:true});await expect(share).toHaveAttribute('aria-disabled','true');await focusedTarget(page,share,scenario);await expect(share).toContainText('Only the workspace owner can manage invitation links.');await expect(palette.locator('.command-palette-status')).toContainText('Only the workspace owner can manage invitation links.');await capture('light-viewer-palette-disabled-focused');await share.press('Enter');await expect(palette).toBeVisible();await expect(page.getByRole('dialog',{name:'Share workspace',exact:true})).toHaveCount(0);await capture('light-viewer-palette-refused');await page.keyboard.press('Escape');await expect(palette).toHaveCount(0);
  }else{
   await invokeWorkspaceCommand(page,'Workspace menu');const menu=page.getByRole('dialog',{name:'Workspace menu',exact:true});await expect(menu).toBeVisible();await capture(scenario.route+'-opened');
   if(scenario.route==='menu'){
    const destinations=menu.getByRole('region',{name:'Settings, account and workspace destinations',exact:true}),share=destinations.getByRole('button',{name:'Share workspace',exact:true});await expect(share).toHaveAttribute('aria-disabled','true');await focusedTarget(page,share,scenario);const reasonId=await share.getAttribute('aria-describedby');expect(reasonId).toBeTruthy();const reason=menu.locator('[id='+JSON.stringify(reasonId)+']');await expect(reason).toBeVisible();await expect(reason).toContainText('Only the workspace owner can manage invitation links.');const box=await reason.boundingBox();expect(box.x).toBeGreaterThanOrEqual(0);expect(box.y+box.height).toBeLessThanOrEqual(scenario.height+1);await capture('narrow-viewer-menu-disabled-focused');await share.press('Enter');await expect(menu).toBeVisible();await expect(page.getByRole('dialog',{name:'Share workspace',exact:true})).toHaveCount(0);
   }else{
    const summary=menu.locator('.studio-menu > summary').filter({hasText:/^View$/});await summary.click();const details=summary.locator('..'),popover=details.locator(':scope > .studio-popover');await expect(details).toHaveAttribute('open','');expect(await popover.locator('button[data-workspace-command]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-workspace-command')))).toEqual(viewCommands);await capture('short-light-view-expanded');await popover.hover();await page.mouse.wheel(0,3600);await expect.poll(()=>popover.evaluate(element=>element.scrollTop)).toBeGreaterThan(0);await capture('short-light-view-scrolled');const last=popover.getByRole('button',{name:'Workspace save and synchronization status',exact:true});await focusedTarget(page,last,scenario);await capture('short-light-view-last-action-focused');await last.press('Escape');await expect(details).not.toHaveAttribute('open','');await expect(summary).toBeFocused();await expect(menu).toBeVisible();
   }
   await menu.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(menu).toHaveCount(0);
  }
  await expect(canvas).toHaveAttribute('data-interaction-ready','true');expect(await canvas.evaluate((element,original)=>element===original,originalCanvas)).toBe(true,'menu and theme actions retain the same 3D canvas');await originalCanvas.dispose();const final=await json(await request.get(`/api/workspaces/${work.id}`));expect(final.events).toEqual(baseline.events);for(const key of ['sequence','reference','sequenceRevision','tracks','annotations','analyses','researchRuns'])expect(final.state[key]).toEqual(baseline.state[key]);expect(posts).toEqual([]);const policies=await json(await request.get(`/api/workspaces/${work.id}/computation-policies`));expect(policies.runs).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await capture('final-rendered-state');await testInfo.attach('responsive-menu-role-receipt',{body:JSON.stringify({layout,scenario,captures,posts,errors,overflow,declaredSynthetic:true,scientificJobs:0,providerJobs:0}),contentType:'application/json'});}
});
