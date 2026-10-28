import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])test(`${layout}: precise rotation uses radians and preserves invalid drafts without scientific edits`,async({page})=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED rotation precision'}}));
 work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'rotation-test',start:0,sequence:'ACGT'.repeat(20),source:'SIMULATED',tracks:[]}}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 const views=[],jobs=[],errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()!=='POST')return;if(path===`/api/workspaces/${work.id}/events`&&request.postDataJSON().type==='view')views.push(request.postDataJSON());if(/^\/api\/(optimize|research|train|generate|alphafold)\b/.test(path))jobs.push(path);});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 if(layout==='immersive'){await invokeWorkspaceCommand(page,'Scene controls');await expect(page.getByRole('dialog',{name:'Scene controls',exact:true})).toBeVisible();}
 const footer=page.locator('.view-footer:visible');await footer.locator('.rotation-precision > summary').click();const input=footer.getByRole('textbox',{name:'Rotation in radians',exact:true});await expect(input).toHaveValue('0');
 await input.fill('-');await input.press('Enter');await expect(input).toHaveValue('-');await expect(input).toHaveAttribute('aria-invalid','true');await expect(footer).toContainText('finite value from -3.14 to 3.14');expect(views).toEqual([]);
 await input.press('Escape');await expect(input).toHaveValue('0');await input.fill('1.234567');await input.hover();await page.mouse.wheel(0,120);await expect(input).toHaveValue('1.234567');expect(views).toEqual([]);
 await input.press('Enter');await expect(footer.locator('output[aria-label="Current rotation"]')).toHaveText('1.234567 rad');
 const read=()=>page.request.get(`/api/workspaces/${work.id}`).then(json);await expect.poll(async()=>(await read()).state.view.rotation).toBe(1.234567);expect(views).toHaveLength(1);
 const saved=await read();for(const key of ['sequence','reference','sequenceRevision','annotations','tracks'])expect(saved.state[key]).toEqual(work.state[key]);expect(saved.events.filter(event=>!['load','view','selection'].includes(event.type))).toEqual([]);expect(jobs).toEqual([]);expect(errors).toEqual([]);
});
