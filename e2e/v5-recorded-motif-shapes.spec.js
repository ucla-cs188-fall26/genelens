import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {applyAction} from '../shared/model.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const cases=[
 {name:'object-hits',hits:{originalRows:2},unavailable:true},
 {name:'string-hits',hits:'Original hit diagnostic',unavailable:true},
 {name:'null-row',hits:[null],unavailable:true},
 {name:'empty',hits:[],unavailable:false},
 {name:'valid-row',hits:[{start:0,end:3,strand:'+',unknown:{original:17}}],unavailable:false},
];
for(const layout of ['studio','immersive'])for(const item of cases)test(`${layout}: imported saved Motif ${item.name} retains raw result and private draft`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED saved Motif '+item.name}}));
 const append=(type,payload)=>{const event={id:crypto.randomUUID(),type,payload,userId:user.id,time:Date.now(),revision:work.revision+1};work={...work,state:applyAction(work.state,event),events:[...work.events,event],revision:event.revision};};
 append('load',{genome:'custom',chrom:'SIMULATED-motif-shapes',start:0,sequence:'AACCGGTT',source:'SIMULATED',tracks:[]});append('view',{center:4,span:36,sceneLevel:'sequence',dockOpen:false,camera:null,panel:'analysis'});
 const record={kind:'motif',input:{sequence:'AACCGGTT',pattern:'AAC',unknown:{original:[17,false]}},result:{status:'SIMULATED stored '+item.name,pattern:'AAC',hits:item.hits,unknown:{original:[17,false,null]}},manifest:{id:'original-motif-'+item.name,module:'motif'}};
 record.manifest.inputs=record.input;append('analysis',record);const archive=await createProjectArchive(work);validateProjectBundle(archive);expect(await verifyProjectArchive(archive)).toBe(true);work=await json(await page.request.post('/api/workspaces/import',{data:archive}));expect(work.state.analyses[0].result).toEqual(record.result);
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:user.id,id:work.id,layout});
 const jobs=[],errors=[];let rejectPageError;const failure=new Promise((_,reject)=>{rejectPageError=reject;});failure.catch(()=>{});page.on('pageerror',error=>{errors.push(error.message);rejectPageError(Error('Actual saved Motif page error: '+error.message));});page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&/^\/api\/(?:optimize|research|train|generate)(?:\/|$)/.test(path))jobs.push(path);});
 let originalCanvas;
 try{await Promise.race([(async()=>{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');originalCanvas=await canvas.elementHandle();
  await invokeWorkspaceCommand(page,'Motif detection');await expectWorkspaceSaved(page,layout);const panel=page.locator('section.optimization'),editor=panel.locator('#solver-input'),draft='{ "private incomplete":';await editor.fill(draft);const before=await json(await page.request.get(`/api/workspaces/${work.id}`));
  await panel.locator('.saved-analyses > button').filter({hasText:record.result.status}).click();await expect(editor).toHaveJSProperty('readOnly',true);expect(JSON.parse(await editor.inputValue())).toEqual(record.input);
  const unavailable=panel.getByText('Recorded motif preview unavailable. Inspect the full result or export the original record.',{exact:true}),batch=panel.getByRole('region',{name:'Motif annotation preparation',exact:true});
  if(item.unavailable){await expect(unavailable).toBeVisible();await expect(batch).toHaveCount(0);await expect(panel.getByRole('button',{name:/^Focus match /})).toHaveCount(0);}else{await expect(unavailable).toHaveCount(0);await expect(batch).toBeVisible();await expect(batch).toContainText(`${item.hits.length} original matches`);await expect(panel.getByText(`${item.hits.length} motif matches on both strands.`,{exact:true})).toBeVisible();}
  const summary=panel.locator('summary').filter({hasText:/^Full result and solver model$/}),disclosure=summary.locator('..');if(!await disclosure.evaluate(node=>node.open))await summary.click();expect(JSON.parse(await disclosure.locator('pre').textContent())).toEqual(record.result);
  const download=page.waitForEvent('download');await panel.getByRole('button',{name:'Export solution',exact:true}).click();const artifact=JSON.parse(await readFile(await(await download).path(),'utf8'));expect(artifact.result).toEqual(record.result);expect(artifact.input).toEqual(record.input);expect(artifact.manifest.id).toBe(record.manifest.id);
  await testInfo.attach('saved-motif-shape',{body:await page.screenshot({path:testInfo.outputPath('saved-motif-shape.png')}),contentType:'image/png'});await panel.getByRole('button',{name:'Return to current draft',exact:true}).click();await expect(editor).toHaveValue(draft);await expect(editor).toHaveJSProperty('readOnly',false);await expectWorkspaceSaved(page,layout);
  const after=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(after.state).toEqual(before.state);expect(after.events).toEqual(before.events);expect(after.revision).toBe(before.revision);expect(jobs).toEqual([]);expect(errors).toEqual([]);expect((await json(await page.request.get(`/api/workspaces/${work.id}/computation-policies`))).runs).toEqual([]);expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);
  await testInfo.attach('saved-motif-shape-receipt',{body:JSON.stringify({layout,case:item.name,unavailable:item.unavailable,workspaceId:work.id,originalResult:record.result,exportedResult:artifact.result,jobs,errors,revision:after.revision,scope:'Actual accepted project archive/import and original Saved UI; declared SIMULATED stored result, not a real new scientific run. Raw result/export/private incomplete draft retained; no annotation or biological authority from structural preview.'}),contentType:'application/json'});
 })(),failure]);}finally{await originalCanvas?.dispose();}
});
