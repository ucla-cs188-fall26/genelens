import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
import {searchLocationGeometry} from './helpers/search-location-geometry.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])test(`${layout}: genuine workspace switch starts with its own private position`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}})),works=[];
 for(const name of ['A','B']){
  let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED private position '+name}}));
  for(const [type,payload]of [['load',{genome:'custom',chrom:'SIMULATED-private-'+name,start:0,sequence:(name==='A'?'AACCGGTT':'TTGGCCAA').repeat(15),source:'SIMULATED',tracks:[]}],['view',{center:60,span:72,sceneLevel:'sequence',dockOpen:false,camera:null,rotation:0,reducedMotion:true}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
  works.push(work);
 }
 const [a,b]=works,saved={revision:a.revision,sequenceRevision:a.state.sequenceRevision?.id||'initial',genome:a.state.genome,chrom:a.state.chrom,start:a.state.start,browseLocation:null,range:{start:40,end:46},selected:{name:'Private A interval',kind:'Selection',start:40,end:46},view:{...a.state.view,privateA:{retained:['A only',null]}}};
 await page.addInitScript(({actor,a,b,saved,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:a}));
  const marker='biolens:test:private-position:'+actor;if(!localStorage.getItem(marker)){localStorage.setItem('biolens:resume:'+actor+':'+a,JSON.stringify(saved));localStorage.setItem(marker,'1');}
  for(const id of [a,b])localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));
  const original=Storage.prototype.setItem,key='biolens:resume:'+actor+':'+b;window.privatePositionWrites=[];window.privatePositionOverflow=false;
  Storage.prototype.setItem=function(name,value){const result=original.call(this,name,value);if(this===localStorage&&name===key){if(window.privatePositionWrites.length<32)window.privatePositionWrites.push(JSON.parse(value));else window.privatePositionOverflow=true;}return result;};
 },{actor:user.id,a:a.id,b:b.id,saved,layout});
 const errors=[],jobs=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&/^\/api\/(?:optimize|research|train|generate)(?:\/|$)/.test(path))jobs.push(path);});
 const position=id=>page.evaluate(({actor,id})=>JSON.parse(localStorage.getItem('biolens:resume:'+actor+':'+id)||'null'),{actor:user.id,id});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-current-location]')).toContainText(a.state.chrom);
 await expect.poll(()=>position(a.id)).toMatchObject({range:{start:40,end:46},selected:{name:'Private A interval'},view:{privateA:saved.view.privateA}});await expectWorkspaceSaved(page,layout);expect(await position(b.id)).toBe(null);
 await invokeWorkspaceCommand(page,'Open workspace controls');const select=page.getByRole('combobox',{name:'Select workspace',exact:true});await expect(select).toBeVisible();const arriving=page.waitForResponse(response=>response.request().method()==='GET'&&new URL(response.url()).pathname==='/api/workspaces/'+b.id);await select.selectOption(b.id);expect((await arriving).ok()).toBe(true);
 await expect(page.locator('[data-current-location]')).toContainText(b.state.chrom);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect.poll(()=>position(b.id)).toMatchObject({range:{start:0,end:1},selected:null});await expectWorkspaceSaved(page,layout);
 const observed=await page.evaluate(()=>({writes:window.privatePositionWrites,overflow:window.privatePositionOverflow}));expect(observed.overflow).toBe(false);expect(observed.writes.length).toBeGreaterThan(0);for(const record of observed.writes){expect(record.view.privateA).toBeUndefined();expect(record.range).toEqual({start:0,end:1});expect(record.selected).toBe(null);expect(record.chrom).toBe(b.state.chrom);}
 await page.screenshot({path:testInfo.outputPath('private-position-workspace-b.png')});
 for(const work of works){const after=await json(await page.request.get(`/api/workspaces/${work.id}`));for(const field of ['sequence','reference','sequenceRevision','annotations','tracks','analyses','researchRuns'])expect(after.state[field]).toEqual(work.state[field]);expect(after.events.slice(work.events.length).every(event=>event.type==='view')).toBe(true);expect((await json(await page.request.get(`/api/workspaces/${work.id}/computation-policies`))).runs).toEqual([]);}
 expect(errors).toEqual([]);expect(jobs).toEqual([]);await testInfo.attach('actual-private-position-writes',{body:JSON.stringify({layout,...observed}),contentType:'application/json'});
 const geometry=await searchLocationGeometry(page);await testInfo.attach('actual-search-location-geometry',{body:JSON.stringify({layout,...geometry}),contentType:'application/json'});await page.screenshot({path:testInfo.outputPath('search-location-geometry.png')});expect(geometry.issues).toEqual([]);
});
