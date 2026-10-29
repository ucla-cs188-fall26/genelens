import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])test(`${layout}: inspect actual viewport text across zoom and menus`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED visual zoom audit'}}));
 const sequence='ACGT'.repeat(5000),features=[{id:'gene-a',name:'Example A',start:2000,end:5000},{id:'gene-b',name:'Example B',start:8000,end:14000}];
 work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-chromosome',start:0,sequence,source:'SIMULATED',tracks:[{id:'visual-genes',kind:'genes',features}]}}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));
 },{actor:user.id,id:work.id,layout});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto('/');
 await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas').first()).toHaveAttribute('data-interaction-ready','true');
 const captures=[];
 async function capture(name){
  await page.evaluate(()=>new Promise(resolve=>{let frames=0;function tick(){if(++frames===30)resolve();else requestAnimationFrame(tick);}requestAnimationFrame(tick);}));
  await page.screenshot({path:testInfo.outputPath(`${name}.png`)});
  const text=await page.locator('.scene').evaluate(element=>[...element.querySelectorAll('*')].filter(node=>node.childElementCount===0&&node.textContent.trim()&&node.getClientRects().length&&getComputedStyle(node).visibility!=='hidden').map(node=>{const r=node.getBoundingClientRect();return {text:node.textContent.trim(),className:node.className,left:r.left,top:r.top,width:r.width,height:r.height};}));
  captures.push({name,text});
 }
 await capture('initial');
 for(const name of ['Helix','Gene','Chromosome','Genome','Bases']){
  await invokeWorkspaceCommand(page,'Scene controls');
  const dialog=page.getByRole('dialog',{name:'Scene controls',exact:true});
  await dialog.getByRole('button',{name,exact:true}).click();
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();
  await capture(name.toLowerCase());
  if(name==='Helix'||name==='Chromosome'){
   const information=page.locator('.scene-view-information');await expect(information).toBeVisible();
   await expect(information).not.toHaveAttribute('open','');
   const panel=await information.boundingBox(),scene=await page.locator('.scene').boundingBox();
   expect(panel.x).toBeLessThan(scene.x+100);expect(panel.y).toBeGreaterThan(scene.y+scene.height/2);
   await information.locator(':scope > summary').click();await expect(information).toHaveAttribute('open','');
   await expect(information).toContainText(name==='Helix'?'idealized DNA helix':'not physical folding');
   await capture(name.toLowerCase()+'-information');await information.locator(':scope > summary').click();
  }
  if(name==='Chromosome'){
   const box=await page.locator('.scene canvas').first().boundingBox();await page.mouse.move(box.x+box.width*.7,box.y+box.height*.55);
   for(const [index,delta]of [[0,-300],[1,-300],[2,600]]){await page.mouse.wheel(0,delta);await capture('wheel-'+index);}
  }
 }
 await invokeWorkspaceCommand(page,'Workspace menu');await capture('workspace-menu');
 const menu=page.getByRole('dialog',{name:'Workspace menu',exact:true});
 await menu.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();await capture('workspace-menu-view');
 await menu.getByRole('button',{name:'Close dialog',exact:true}).click();
 await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
 await page.getByRole('searchbox',{name:'Search commands',exact:true}).fill('gene');await capture('command-palette');await page.keyboard.press('Escape');
 await page.locator('.scene canvas').first().click({button:'right',position:{x:900,y:150}});
 await expect(page.locator('.viewport-context-menu')).toBeVisible();await capture('context-menu');await page.keyboard.press('Escape');
 expect(errors).toEqual([]);await testInfo.attach('actual-viewport-text',{body:JSON.stringify({layout,captures,errors},null,2),contentType:'application/json'});
});
