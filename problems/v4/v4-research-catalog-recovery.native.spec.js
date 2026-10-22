// Prospective ONLY: outside e2e/default census; UNRUN. Real workspace/run
// recording/download, controlled SIMULATED science POST and auxiliary catalog.
import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {researchExamples} from '../../shared/research-examples.js';
import {researchArtifactEntry,researchArtifactUrl} from '../../shared/research-artifact-catalog.js';
async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
for(const layout of ['Studio','Immersive'])test(`${layout}: auxiliary catalog recovery does not retain completed research busy or change its immutable export`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}})),work=await json(await page.request.post('/api/workspaces',{data:{name:`SIMULATED catalog recovery ${layout}`}}));
 await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED_catalog',start:0,sequence:'ATGGCTTAA',source:'SIMULATED',tracks:[]}}}));
 await page.addInitScript(identity=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+identity.user,JSON.stringify({workspaceId:identity.workspace}));},{user:user.id,workspace:work.id});
 const {set,name}=researchArtifactEntry('rare-v4-f6877fd','rare_manifest.json'),catalog=[{...set,setId:set.id,name,url:researchArtifactUrl(set,name),manifestUrl:researchArtifactUrl(set,set.manifest),valueKind:'simulated'}];
 const result={status:'completed',method:'SIMULATED controlled UI response; no solver executed',data_source:'Synthetic UI fixture, not patient observations',metrics:{solver_failures:0,expected_benefit:3},monthly:[]},science=[],catalogReads=[],writes=[],errors=[];let release;const held=new Promise(resolve=>{release=resolve;});
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST')writes.push({path:new URL(request.url()).pathname,body:request.postDataJSON()});});
 await page.route('**/api/research/artifacts',async route=>{expect(route.request().method()).toBe('GET');catalogReads.push(route.request().url());if(catalogReads.length===2){await held;await route.fulfill({status:503,json:{error:'SIMULATED auxiliary catalog offline'}});}else await route.fulfill({json:catalog});});
 await page.route(`**/api/workspaces/${work.id}/research/rare`,async route=>{expect(route.request().method()).toBe('POST');science.push(route.request().postDataJSON());expect(science).toHaveLength(1);await route.fulfill({json:result});});
 const read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`));
 try{
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();await page.getByRole('button',{name:'Research prototypes',exact:true}).click();
  const editor=page.locator('#research-input'),panel=page.locator('section.optimization').filter({has:editor}),section=panel.locator('.benchmark-section'),run=panel.getByRole('button',{name:'Run research model',exact:true});await expect(section).toContainText('cumulative-evidence-review-v2');await expect(section).toContainText('not patient observations');
  const input=structuredClone(researchExamples.rare);input.policy='static_milp';Object.assign(input.config,{cases:8,months:2,capacity:2,seed:710});const draft=JSON.stringify(input);await editor.fill(draft);await run.click();
  await expect.poll(()=>catalogReads.length).toBe(2);await expect(run).toBeEnabled();await expect(section).toContainText('Loading published artifact catalog');await expect.poll(async()=>(await read()).events.filter(event=>event.type==='research').length).toBe(1);await expect(editor).toHaveValue(draft);
  async function exported(){const waiting=page.waitForEvent('download');await panel.getByRole('button',{name:'Export research result',exact:true}).click();return JSON.parse(await fs.readFile(await(await waiting).path(),'utf8'));}
  const before=await exported();expect(before.result).toEqual(result);expect(before.manifest.status).toBe('completed');expect(before.manifest.inputs).toEqual(input);const recorded=(await read()).events.filter(event=>event.type==='research');expect(recorded).toHaveLength(1);expect(recorded[0].payload.manifest.id).toBe(before.manifest.id);
  release();await expect(section).toContainText('SIMULATED auxiliary catalog offline');await expect(run).toBeEnabled();const priorWrites=structuredClone(writes),priorState=(await read()).state;
  const retry=section.getByRole('button',{name:'Retry artifact catalog',exact:true});await retry.focus();await page.keyboard.press('Enter');await expect.poll(()=>catalogReads.length).toBe(3);await expect(section).toContainText('cumulative-evidence-review-v2');await expect(retry).toHaveCount(0);await expect(editor).toHaveValue(draft);expect(await exported()).toEqual(before);expect(science).toHaveLength(1);expect(writes).toEqual(priorWrites);expect((await read()).state).toEqual(priorState);expect((await read()).events.filter(event=>event.type==='research')).toEqual(recorded);expect(errors).toEqual([]);
  await testInfo.attach('catalog-scope.json',{body:JSON.stringify({schema:1,diagnosticOnly:true,layout,workspaceId:work.id,runId:before.manifest.id,catalogReads:catalogReads.length,sciencePosts:science.length,resultSource:'SIMULATED controlled response; no scientific execution',providerAcceptance:false}),contentType:'application/json'});await page.screenshot({path:testInfo.outputPath('catalog-recovered.png')});
 }finally{release();}
});
