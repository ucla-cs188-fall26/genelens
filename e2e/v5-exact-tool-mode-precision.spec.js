import {test,expect} from '@playwright/test';
import {openExactPrecision} from './helpers/exact-precision.js';

async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
async function command(page,label){
 await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();
 await page.keyboard.press('Control+k');
 const palette=page.getByRole('dialog',{name:'Command palette',exact:true});
 await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);
 await palette.getByRole('button',{name:label,exact:true}).click();
}
for(const layout of ['studio','immersive'])test(`${layout}: precision previews stay local and annotation requires explicit save`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED optional exact precision'}}));
 for(const [type,payload]of [['load',{genome:'custom',chrom:'SIMULATED-precision',start:1000,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}],['view',{center:1048,span:96,sceneLevel:'sequence',dockOpen:false}]]){
  work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 }
 const read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`));
 const writes=[],errors=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length===64)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:work.id,layout});
 page.on('pageerror',error=>keep(errors,error.message));
 page.on('request',request=>{if(request.method()!=='GET'&&new URL(request.url()).pathname.startsWith('/api/'))keep(writes,{method:request.method(),path:new URL(request.url()).pathname,payload:request.postDataJSON()});});
 try{
  await page.goto('/');
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  const baseline=await read();
  await command(page,'Base-snapped range');
  const tools=page.getByRole('region',{name:'Exact genomic tools',exact:true});
  await expect(tools.locator('details.exact-precision')).not.toHaveAttribute('open','');
  for(const label of ['Genomic annotation text','Genomic annotation color'])await expect(tools.getByLabel(label,{exact:true})).toHaveCount(0);
  await expect(tools.getByRole('button',{name:'Save highlight',exact:true})).toHaveCount(0);
  await openExactPrecision(page);
  const first=tools.getByLabel('Selection first base',{exact:true}),last=tools.getByLabel('Selection last base',{exact:true});
  await last.fill('6');await first.fill('3');
  await expect(tools.getByLabel('Selection coverage',{exact:true})).toHaveText('Prepared range: bases 3-6; 4 bases.');
  const inspector=page.locator('.inspector');
  if(!await inspector.isVisible())await command(page,'Properties panel');
  await expect(inspector.getByRole('heading',{name:'Selected sequence',exact:true})).toBeVisible();
  await expect.poll(async()=>(await inspector.locator('.inspection dd').allTextContents()).slice(2,4).map(value=>value.replace(/\D/g,''))).toEqual(['1003','1006']);
  const afterPreview=await read();
  expect(afterPreview.state).toEqual(baseline.state);expect(afterPreview.events).toEqual(baseline.events);expect(afterPreview.revision).toBe(baseline.revision);expect(writes).toEqual([]);
  await command(page,'Highlight interval');
  await openExactPrecision(page);
  await last.fill('6');await first.fill('3');
  await tools.getByLabel('Genomic annotation text',{exact:true}).fill('SIMULATED explicit precision highlight');
  expect((await read()).state.annotations).toHaveLength(0);
  await tools.getByRole('button',{name:'Save highlight',exact:true}).click();
  await expect.poll(async()=>(await read()).state.annotations.length).toBe(1);
  expect((await read()).state.annotations[0]).toMatchObject({start:2,end:6,label:'SIMULATED explicit precision highlight',kind:'highlight'});
  expect(writes.filter(row=>row.payload?.type==='annotation')).toHaveLength(1);
  expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{
  await testInfo.attach('bounded-mode-precision-ledger',{body:JSON.stringify({layout,writes,errors,overflow}),contentType:'application/json'});
 }
});
