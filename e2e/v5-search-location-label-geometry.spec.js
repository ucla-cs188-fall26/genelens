import {test,expect} from '@playwright/test';
import {searchLocationGeometry} from './helpers/search-location-geometry.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])test(`${layout}: actual current location remains readable beside keyboard Search`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED Search location geometry'}}));
 work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-search-location',start:100,sequence:'AACCGGTT'.repeat(15),source:'SIMULATED',tracks:[]}}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));
  localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
 },{actor:user.id,id:work.id,layout});
 const errors=[],jobs=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&/^\/api\/(?:optimize|research|train|generate)(?:\/|$)/.test(path))jobs.push(path);});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);
 const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const original=await canvas.elementHandle();
 try{
  const label=page.locator('[data-current-location]');await expect(label).toBeVisible();await expect(label).toContainText(work.state.chrom);
  const input=page.getByRole('combobox',{name:'Search genome',exact:true});await expect(input).toHaveAttribute('aria-describedby',await label.getAttribute('id'));
  const geometry=await searchLocationGeometry(page);await testInfo.attach('actual-search-location-geometry',{body:JSON.stringify({layout,...geometry}),contentType:'application/json'});await page.screenshot({path:testInfo.outputPath('search-location-geometry.png')});
  expect(await canvas.evaluate((node,old)=>node===old&&node.isConnected,original)).toBe(true);expect(errors).toEqual([]);expect(jobs).toEqual([]);
  const after=await json(await page.request.get(`/api/workspaces/${work.id}`));for(const field of ['sequence','start','genome','chrom','reference','sequenceRevision','annotations','tracks','analyses','researchRuns'])expect(after.state[field]).toEqual(work.state[field]);expect(after.events.slice(work.events.length).every(event=>event.type==='view')).toBe(true);expect((await json(await page.request.get(`/api/workspaces/${work.id}/computation-policies`))).runs).toEqual([]);
  expect(geometry.issues).toEqual([]);
 }finally{await original.dispose();}
});
