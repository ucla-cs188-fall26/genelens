import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])for(const kind of ['malformed','unsupported'])test(`${layout}: ${kind} tutorial original survives reading until reviewed replacement`,async({page},testInfo)=>{
 await page.setViewportSize({width:390,height:900});
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED retained tutorial preferences'}}));
 work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'tutorial-recovery',start:0,sequence:'ACGT'.repeat(40),source:'SIMULATED',tracks:[]}}}))).workspace;
 const raw=kind==='malformed'?'{\r\n ORIGINAL 900719925474099312345\n':'{ "version": 99, "opaque": 900719925474099312345, "text": "future original" }',key='biolens:tutorial:v1:'+encodeURIComponent(user.id),foreign='biolens:tutorial:v1:SIMULATED-foreign';
 await page.addInitScript(({actor,id,layout,key,raw,foreign})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem(key,raw);localStorage.setItem(foreign,'{ foreign original');
  localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:work.id,layout,key,raw,foreign});
 const errors=[],jobs=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/(?:optimize|research|train|generate|pretrained-generate|jobs|similarity)(?:\/|$)/.test(new URL(request.url()).pathname))jobs.push(new URL(request.url()).pathname);});
 const stored=()=>page.evaluate(key=>localStorage.getItem(key),key);
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas').first()).toHaveAttribute('data-interaction-ready','true');await invokeWorkspaceCommand(page,'Personalized tutorial');
 const guide=page.getByRole('region',{name:'Personalized BioLens tutorial',exact:true}),retained=guide.getByRole('region',{name:'Retained tutorial preferences',exact:true});await expect(retained).toBeVisible();
 await expect(retained.getByRole('textbox',{name:'Original tutorial preferences',exact:true})).toHaveAttribute('readonly','');expect(await stored()).toBe(raw);
 await expect(retained.getByRole('button',{name:'Replace saved tutorial preferences',exact:true})).toBeDisabled();
 const downloadPromise=page.waitForEvent('download');await retained.getByRole('button',{name:'Download original tutorial preferences',exact:true}).click();const download=await downloadPromise;expect(await readFile(await download.path(),'utf8')).toBe(raw);
 await guide.getByRole('button',{name:'Reset tutorial choices',exact:true}).click();expect(await stored()).toBe(raw);await guide.getByRole('checkbox',{name:'Use pretrained chat without training',exact:true}).check();await guide.getByRole('button',{name:'Preview setup',exact:true}).click();await guide.getByRole('button',{name:'Read guide without applying setup',exact:true}).click();expect(await stored()).toBe(raw);
 await retained.getByRole('checkbox',{name:'I reviewed the original and want to replace it with my current choices',exact:true}).check();const replace=retained.getByRole('button',{name:'Replace saved tutorial preferences',exact:true});await replace.scrollIntoViewIfNeeded();await expect.poll(()=>replace.evaluate(element=>{const box=element.getBoundingClientRect();return element.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));})).toBe(true);await replace.click();await expect(retained).toHaveCount(0);
 const replaced=JSON.parse(await stored());expect(replaced.version).toBe(1);expect(replaced.goals).toEqual(['pretrained']);expect(await page.evaluate(key=>localStorage.getItem(key),foreign)).toBe('{ foreign original');
 const final=await json(await page.request.get(`/api/workspaces/${work.id}`));for(const field of ['sequence','reference','sequenceRevision','annotations','tracks'])expect(final.state[field]).toEqual(work.state[field]);expect(jobs).toEqual([]);expect(errors).toEqual([]);
 await testInfo.attach('tutorial-original-recovery',{body:JSON.stringify({layout,kind,exactOriginalDownloaded:true,explicitReplacement:true,scientificJobs:jobs,errors}),contentType:'application/json'});
});
