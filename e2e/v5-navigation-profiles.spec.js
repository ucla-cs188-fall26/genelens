import {test,expect} from '@playwright/test';
import {chooseNavigationInput} from './helpers/navigation-input-profile.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])test(`${layout}: deliberate visible wheel profiles share main and 2D axis commands without scientific mutations`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED navigation profiles'}}));
 for(const[type,payload]of [['load',{genome:'custom',chrom:'profile-sequence',start:1000,sequence:'ACGT'.repeat(250),source:'SIMULATED',tracks:[]}],['view',{center:1500,span:200,sceneLevel:'sequence',dockOpen:false}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 const errors=[],jobs=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/(optimize|train|generate|research|alphafold)\b/.test(new URL(request.url()).pathname))jobs.push(new URL(request.url()).pathname);});
 const read=()=>page.request.get(`/api/workspaces/${work.id}`).then(json),view=async()=>(await read()).state.view;
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('main.main .scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');
 await chooseNavigationInput(page,'mouse');let before=await view();await canvas.hover();await page.mouse.wheel(0,-60);await expect.poll(async()=>(await view()).span).toBeLessThan(before.span);
 await chooseNavigationInput(page,'trackpad');before=await view();await canvas.hover();await page.mouse.wheel(0,40);await expect.poll(async()=>(await view()).center).toBeGreaterThan(before.center);expect((await view()).span).toBe(before.span);
 before=await view();await page.keyboard.down('Control');try{await page.mouse.wheel(0,-60);}finally{await page.keyboard.up('Control');}await expect.poll(async()=>(await view()).span).toBeLessThan(before.span);
 await chooseNavigationInput(page,'trackpad','reverse');before=await view();await canvas.hover();await page.mouse.wheel(0,40);await expect.poll(async()=>(await view()).center).toBeLessThan(before.center);expect((await view()).span).toBe(before.span);
 await chooseNavigationInput(page,'mouse');await invokeWorkspaceCommand(page,'Scene controls');const dialog=page.getByRole('dialog',{name:'Scene controls',exact:true});await dialog.getByRole('button',{name:'2D tracks',exact:true}).click();await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();
 const tracks=page.getByRole('region',{name:'2D genome tracks',exact:true});await expect(tracks).toBeVisible();before=await view();const box=await tracks.locator('svg').boundingBox();expect(box).toBeTruthy();await page.mouse.move(box.x+box.width*.6,box.y+Math.min(30,box.height/2));await page.mouse.wheel(40,0);await expect.poll(async()=>(await view()).center).toBeGreaterThan(before.center);expect((await view()).span).toBe(before.span);

 await invokeWorkspaceCommand(page,'Scene controls');const basesDialog=page.getByRole('dialog',{name:'Scene controls',exact:true});await basesDialog.getByRole('button',{name:'Bases',exact:true}).click();await basesDialog.getByRole('button',{name:'Close dialog',exact:true}).click();
 const baseLabels=tracks.locator('text[data-base="true"]');await expect(baseLabels).toHaveCount(72);
 const forward=await baseLabels.evaluateAll(nodes=>nodes.map(node=>({x:Number(node.getAttribute('x')),base:node.textContent})));
 await invokeWorkspaceCommand(page,'Reverse-complement display');await expect(tracks).toContainText('Reverse-complement display; decreasing canonical coordinates left to right.');await expect(baseLabels).toHaveCount(72);
 const reverse=await baseLabels.evaluateAll(nodes=>nodes.map(node=>({x:Number(node.getAttribute('x')),base:node.textContent}))),complement={A:'T',T:'A',C:'G',G:'C'};
 for(let index=0;index<forward.length;index++){expect(reverse[index].x+forward[index].x).toBeCloseTo(1124,8);expect(reverse[index].base).toBe(complement[forward[index].base]);}
 before=await view();const reverseBox=await tracks.locator('svg').boundingBox();await page.mouse.move(reverseBox.x+reverseBox.width*.6,reverseBox.y+Math.min(30,reverseBox.height/2));await page.mouse.wheel(40,0);await expect.poll(async()=>(await view()).center).toBeLessThan(before.center);expect((await view()).span).toBe(before.span);
 const final=await read();for(const key of ['sequence','reference','sequenceRevision','annotations','tracks'])expect(final.state[key]).toEqual(work.state[key]);expect(jobs).toEqual([]);expect(errors).toEqual([]);
 await testInfo.attach('original-input-profile-evidence',{body:JSON.stringify({layout,finalView:final.state.view,scientificJobs:jobs,errors}),contentType:'application/json'});
});
