import {test,expect} from '@playwright/test';
import {applyAction} from '../shared/model.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {validateProjectBundle} from '../shared/import-format.js';

async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
async function command(page,label){
 await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
 const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();
}
for(const layout of ['studio','immersive'])test(`${layout}: reference picker explains failed metadata and retries through the original request path`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED metadata recovery'}}));
 // Inert reference-shaped simulated DNA is imported as a verified archive;
 // the live load API must continue rejecting fabricated reference provenance.
 const load={id:crypto.randomUUID(),revision:work.revision+1,userId:user.id,time:Date.now(),type:'load',payload:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}};
 work={...work,state:applyAction(work.state,load),events:[...work.events,load],revision:load.revision};const archive=await createProjectArchive(work);validateProjectBundle(archive);expect(await verifyProjectArchive(archive)).toBe(true);work=await json(await page.request.post('/api/workspaces/import',{data:archive}));
 work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'view',payload:{center:48,span:96,sceneLevel:'sequence',dockOpen:false}}}))).workspace;
 const read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`)),before=await read(),writes=[],errors=[];let requests=0,overflow=false;
 const keep=(rows,value)=>{if(rows.length===32)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 await page.route('**/api/genome/hg38/chromosomes',route=>{requests++;return requests===1?route.fulfill({status:503,json:{error:'SIMULATED metadata unavailable'}}):route.fulfill({json:[{name:'chr1',size:10000}]});});
 await page.route('**/api/genome/hg38/tracks',route=>route.fulfill({json:[]}));
 page.on('pageerror',error=>keep(errors,error.message));page.on('request',request=>{if(request.method()!=='GET'&&new URL(request.url()).pathname.startsWith('/api/'))keep(writes,{method:request.method(),path:new URL(request.url()).pathname});});
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await command(page,'Scene collection');
  const sidebar=page.locator('[data-ordinary-surface="collection"]');await expect(sidebar).toBeVisible();await sidebar.getByText('Reference sequences',{exact:true}).click();const catalog=sidebar.getByRole('region',{name:'Reference sequence catalog',exact:true});
  await expect(catalog.getByRole('status')).toContainText('Chromosome metadata unavailable for hg38.');await expect(catalog.getByRole('status')).toContainText('SIMULATED metadata unavailable');await expect(catalog.getByRole('button',{name:/^Open reference sequence /})).toHaveCount(0);expect(requests).toBe(1);
  await catalog.getByRole('button',{name:'Retry reference metadata',exact:true}).click();await expect(catalog.getByRole('button',{name:'Open reference sequence chr1',exact:true})).toBeEnabled();await expect(catalog.getByRole('button',{name:'Retry reference metadata',exact:true})).toHaveCount(0);expect(requests).toBe(2);
  expect(await read()).toEqual(before);expect(writes).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-picker-recovery-ledger',{body:JSON.stringify({layout,requests,writes,errors,overflow}),contentType:'application/json'});}
});
