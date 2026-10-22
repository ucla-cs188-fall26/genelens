import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';
import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

for(const layout of ['Studio','Immersive'])test(`${layout}: stopping and resuming evidence preserves source intent and loaded rows`,async({page},testInfo)=>{
 const user={guest:false,id:'retrieval-user',name:'Retrieval tester'},tracks=['a','b'].map(id=>({id,label:'Evidence '+id,source:'UCSC',kind:'signal',type:'bigWig',features:[]}));
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'hg38',chrom:'chr1',start:1450,sequence:'ACGT'.repeat(30),tracks}});
 state.trackIntents=tracks.map(({features,...track})=>track);state.view={...state.view,center:1500,span:72,sceneLevel:'sequence',dockOpen:true};
 const work={id:'retrieval-work',owner:user.id,state,initial:structuredClone(state),events:[],revision:0,members:[user]},requests=[],errors=[];
 let hold=false,release,completedHeld=0;const gate=new Promise(resolve=>release=resolve);
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({userId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+userId,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{userId:user.id,layout});
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname;let data=work;
  if(path==='/api/auth/me')data={user};else if(path==='/api/organisms')data=[];else if(path==='/api/workspaces')data=[work];
  else if(path.endsWith('/chromosomes'))data=[{name:'chr1',size:100000}];
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(path==='/api/track'){
   const id=url.searchParams.get('id'),held=hold&&id==='a';requests.push({id,held});if(held)await gate;
   data={...tracks.find(track=>track.id===id),status:'complete',sourceVersion:'v1',features:[{id:'observed-'+id,start:1500,end:1502,value:7}],completeness:{complete:true}};
   await fulfillEvidenceFixture(route,data);if(held)completedHeld++;return;
  }else if(path==='/api/region'){const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));data={genome:'hg38',chrom:'chr1',start,end,sequence:'A'.repeat(Math.min(100000,end-start)),tracks:[]};}
  else if(path.endsWith('/events')){const body=route.request().postDataJSON(),event={...body,revision:++work.revision,userId:user.id,time:Date.now()};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
  else if(path.endsWith('/models')||path.includes('/alphafold/')||path.endsWith('/tracks'))data=[];
  await fulfillEvidenceFixture(route,data);
 });
 try{
  await page.goto('/');
  if(!await page.getByText(/^Evidence sources and coverage/).isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();
  const coverage=page.locator('details').filter({has:page.locator(':scope > summary').filter({hasText:/^Evidence sources and coverage/})}).first();await coverage.locator(':scope > summary').click();
  const source=id=>coverage.locator('details').filter({has:page.locator(':scope > summary').filter({hasText:new RegExp('^Evidence '+id+' ·')})}).first();
  await expect(source('a').locator(':scope > summary')).toContainText('complete');await expect(source('b').locator(':scope > summary')).toContainText('complete');
  await source('a').locator(':scope > summary').click();await source('b').locator(':scope > summary').click();
  const records=id=>source(id).locator('details').filter({has:page.locator(':scope > summary').filter({hasText:/^Original source record inspector/})});
  await records('a').locator(':scope > summary').click();await records('b').locator(':scope > summary').click();
  await expect(records('a').locator('pre')).toContainText('observed-a');await expect(records('b').locator('pre')).toContainText('observed-b');
  const intents=structuredClone(work.state.trackIntents),overlays=structuredClone(work.state.overlays);
  await source('a').getByRole('button',{name:'Stop retrieval for Evidence a',exact:true}).click();await expect(source('a').locator(':scope > summary')).toContainText('cancelled');
  hold=true;await source('a').getByRole('button',{name:'Resume retrieval for Evidence a',exact:true}).click();await expect.poll(()=>requests.filter(request=>request.held).length).toBe(1);
  await expect(records('a').locator('pre')).toContainText('observed-a');await expect(records('b').locator('pre')).toContainText('observed-b');
  await source('a').getByRole('button',{name:'Stop retrieval for Evidence a',exact:true}).click();release();await expect.poll(()=>completedHeld).toBe(1);
  await expect(source('a').locator(':scope > summary')).toContainText('cancelled');await expect(records('a').locator('pre')).toContainText('observed-a');
  hold=false;await source('a').getByRole('button',{name:'Resume retrieval for Evidence a',exact:true}).click();await expect(source('a').locator(':scope > summary')).toContainText('complete');
  expect(work.state.trackIntents).toEqual(intents);expect(work.state.overlays).toEqual(overlays);expect(work.events.some(event=>['track','removeTrack','edit','overlay'].includes(event.type))).toBe(false);expect(errors).toEqual([]);
 }finally{release();await testInfo.attach('evidence-subscriber-controls',{contentType:'application/json',body:JSON.stringify({requests,errors,events:work.events})});}
});
