import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';
import {findVisibleSequenceContact} from './helpers/visible-sequence-contact.js';

// Actual App/viewer navigation and exact-base picking. Controlled HTTP metadata
// and DNA only; not live-provider fairness, device latency or biological evidence.
for(const layout of ['studio','immersive'])test(`${layout}: settled pan prefetches one adjacent interval and the next visible pan reuses exact coverage`,async({page},testInfo)=>{
 const user={id:'SIMULATED-prefetch-'+layout,name:'SIMULATED prefetch viewer',guest:false};
 let initial=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED-working',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 for(const key of Object.keys(initial.overlays))initial=applyAction(initial,{type:'overlay',payload:{key,enabled:false}});
 const view={...initial.view,center:1036,span:72,sceneLevel:'sequence',camera:null,dockOpen:false,strand:'+'};
 const event={id:'SIMULATED-browse',type:'browse',payload:{genome:'hg38',chrom:'chr1',start:1000,end:1072,view},revision:1,time:1,userId:'SIMULATED-owner'};
 const work={id:'SIMULATED-prefetch-work-'+layout,name:'SIMULATED viewer prefetch',owner:'SIMULATED-owner',members:[user.id],roles:{[user.id]:'viewer'},initial,state:applyAction(initial,event),revision:1,events:[event]},before=structuredClone(work);
 const requests=[],writes=[],errors=[],unknown=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length>=64)overflow=true;else rows.push(value);};
 page.on('pageerror',error=>keep(errors,error.message.slice(0,1000)));
 await page.addInitScript(({actor,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,layout});
 await page.route('**/api/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;let data;
  if(request.method()!=='GET'){keep(writes,{path,method:request.method()});return route.fulfill({status:400,json:{error:'No mutation authorized in viewer prefetch fixture'}});}
  if(path==='/api/auth/me')data={user};else if(path==='/api/workspaces')data=[work];else if(path===`/api/workspaces/${work.id}`)data=work;
  else if(path==='/api/organisms')data=[{id:'hg38',name:'SIMULATED reference metadata'}];
  else if(path==='/api/genome/hg38/chromosomes')data=[{name:'chr1',size:10000}];
  else if(path==='/api/genome/hg38/tracks')data=[];
  else if(path==='/api/region'){
   const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end')),purpose=url.searchParams.get('purpose');
   expect(url.searchParams.get('genome')).toBe('hg38');expect(url.searchParams.get('chrom')).toBe('chr1');expect(url.searchParams.get('tracks')).toBe('false');expect(['visible-sequence','prefetch']).toContain(purpose);
   expect(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>start&&end<=10000&&end-start<=100000).toBe(true);keep(requests,{start,end,purpose});
   data={genome:'hg38',chrom:'chr1',start,end,sequence:'C'.repeat(end-start),source:'UCSC',sourceVersion:'SIMULATED-prefetch-v1',fetchedAt:'2026-10-23T00:00:00.000Z',tracks:[]};
  }else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(path.endsWith('/models')||path.includes('/alphafold/'))data=[];
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared prefetch fixture read'}});}
  return fulfillEvidenceFixture(route,data);
 });
 const command=async label=>{await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();};
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await expect.poll(()=>requests.length).toBe(1);expect(requests[0]).toEqual({start:1000,end:1072,purpose:'visible-sequence'});
  if(layout==='immersive')await command('Pan right');
  const pan=page.getByRole('button',{name:'Pan right',exact:true});await expect(pan).toBeVisible();await pan.click();
  await expect.poll(()=>requests.filter(row=>row.purpose==='visible-sequence').length).toBe(2);
  // Integer coverage width changes from72 to73 on the first fractional pan;
  // only the next same-scale committed interval establishes direction.
  const prefetchResponse=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/region'&&new URL(response.url()).searchParams.get('purpose')==='prefetch');
  await pan.click();await expect.poll(()=>requests.filter(row=>row.purpose==='prefetch').length).toBe(1);await (await prefetchResponse).finished();
  const visible=requests.filter(row=>row.purpose==='visible-sequence');
  expect(visible).toEqual([{start:1000,end:1072,purpose:'visible-sequence'},{start:1072,end:1094,purpose:'visible-sequence'},{start:1094,end:1116,purpose:'visible-sequence'}]);
  // Transport fetches only gaps; the current full viewport is1043..1116,
  // not the final22-base network fragment. Speculation uses its full73-base scale.
  expect(requests.find(row=>row.purpose==='prefetch')).toEqual({start:1116,end:1189,purpose:'prefetch'});
  await pan.click();if(layout==='immersive')await page.getByRole('dialog',{name:'Scene controls',exact:true}).getByRole('button',{name:'Close dialog',exact:true}).click();
  await expect(async()=>{const contact=await findVisibleSequenceContact(page,{genome:'hg38',chrom:'chr1',start:1064,sequence:'C'.repeat(73),view:{...view,center:1100.8}});await page.mouse.move(contact.point.x,contact.point.y);await expect(page.getByRole('tooltip')).toContainText('C · G');}).toPass({timeout:20000});
  expect(requests.filter(row=>row.purpose==='visible-sequence')).toHaveLength(3);expect(writes).toEqual([]);expect(errors).toEqual([]);expect(unknown).toEqual([]);expect(overflow).toBe(false);expect(work).toEqual(before);
 }finally{await testInfo.attach('bounded-prefetch-scope',{body:JSON.stringify({requests,writes,errors,unknown,overflow,scope:'Controlled exact reference DNA; native viewer pan and picking, not live provider performance'}),contentType:'application/json'});}
});
