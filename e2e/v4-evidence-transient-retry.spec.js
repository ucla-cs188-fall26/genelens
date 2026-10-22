import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';
import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

// Controlled transport failures, not a claim about a live UCSC outage.
for(const layout of ['studio','immersive'])for(const failure of ['503','network'])test(`${layout}: evidence automatically recovers ${failure} without a manual retry or document mutation`,async({page},testInfo)=>{
 const user={id:'automatic-retry-user',guest:false,name:'Evidence retry fixture'};
 const source={id:'retry-signal',label:'Recoverable evidence',source:'UCSC',kind:'signal',type:'bigWig'};
 const state=applyAction(initialState(),{id:'source-load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:1450,sequence:'ACGT'.repeat(30),tracks:[{...source,features:[]}]}});
 state.trackIntents=[source];state.view={...state.view,center:1500,span:72,sceneLevel:'sequence'};
 const work={id:'automatic-evidence-retry',owner:user.id,state,initial:structuredClone(state),revision:0,events:[],members:[user]};
 const original=structuredClone(state),requests=[],errors=[],unexpected=[];let failedUrl,release,retried=false;
 const gate=new Promise(resolve=>release=resolve);page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({userId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout}));},{userId:user.id,layout});
 await page.route('**/api/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;let data;
  if(path==='/api/track'){
   requests.push(url.href);
   if(!failedUrl){failedUrl=url.href;if(failure==='network')return route.abort('failed');return route.fulfill({status:503,headers:{'Retry-After':'1'},json:{error:'Controlled temporary transport failure'}});}
   if(url.href===failedUrl&&!retried){retried=true;await gate;}
   data={...source,status:'complete',sourceVersion:'fixture-v1',features:[{id:'observed',start:1500,end:1502,value:7}],completeness:{complete:true}};
  }else if(path==='/api/auth/me')data={user};
  else if(path==='/api/workspaces')data=[work];
  else if(path===`/api/workspaces/${work.id}`)data=work;
  else if(path==='/api/organisms')data=[];
  else if(path.endsWith('/chromosomes'))data=[{name:'chr1',size:100000}];
  else if(path.endsWith('/chromosome-overview'))data={genome:'hg38',chrom:'chr1',size:100000,genes:[],bins:[],source:'UCSC'};
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(path==='/api/region'){const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));data={genome:'hg38',chrom:'chr1',start,end,sequence:'A'.repeat(Math.min(100000,end-start)),tracks:[]};}
  else if(path.endsWith('/events')){const body=request.postDataJSON();if(body.type!=='view'){unexpected.push(body.type);return route.fulfill({status:400,json:{error:'No document changes allowed'}});}const event={...body,revision:++work.revision,userId:user.id};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
  else if(path.endsWith('/models')||path.includes('/alphafold/')||path.endsWith('/tracks')||path.endsWith('/search'))data=[];
  else{unexpected.push(`${request.method()} ${path}`);return route.fulfill({status:400,json:{error:'Unexpected fixture request'}});}
  return fulfillEvidenceFixture(route,data);
 });
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);
  await expect.poll(()=>retried).toBe(true);
  if(!await page.getByText(/^Evidence sources and coverage/).isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();
  const coverage=page.locator('details').filter({has:page.locator(':scope > summary').filter({hasText:/^Evidence sources and coverage/})}).first();await coverage.locator(':scope > summary').click();
  const summary=coverage.locator('details > summary').filter({hasText:/^Recoverable evidence /}).first();
  await expect(summary).toContainText(/retrying/i);
  release();await expect(summary).toContainText('complete');
  expect(requests.filter(url=>url===failedUrl)).toHaveLength(2);
  expect(work.state.sequence).toBe(original.sequence);expect(work.state.trackIntents).toEqual(original.trackIntents);expect(work.state.overlays).toEqual(original.overlays);
  expect(work.events.every(event=>event.type==='view')).toBe(true);expect(errors).toEqual([]);expect(unexpected).toEqual([]);
 }finally{release();await testInfo.attach('automatic-evidence-transport',{contentType:'application/json',body:JSON.stringify({failure,requests,errors,unexpected})});}
});
