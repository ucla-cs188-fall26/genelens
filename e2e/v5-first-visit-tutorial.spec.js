import {fulfillPublishedWorkspaceFixture} from './helpers/published-workspace-fixture.js';
import {workspaceSummary} from '../server/workspace-summary.js';
import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

// Real auth bootstrap derives newSession from a verified created guest. Only
// the existing guest handshake is allowed to mutate; no tutorial setup is run.
for(const layout of ['studio','immersive'])for(const response of ['opened','not-now'])test(`${layout}: new guest can ${response} the optional guide without setup`,async({page},testInfo)=>{
 const user={id:`SIMULATED-new-${layout}-${response}`,name:'SIMULATED new guest',guest:true};
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 const work={id:`SIMULATED-first-work-${layout}-${response}`,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]},original=structuredClone(work);
 const errors=[],unexpected=[],guestPosts=[];let authenticated=false,overflow=false;
 const keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout})=>{
  if(localStorage.getItem('SIMULATED-first-visit-seeded'))return;
  localStorage.setItem('SIMULATED-first-visit-seeded','1');
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:work.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(path==='/api/auth/guest'&&request.method()==='POST'){
   keep(guestPosts,{path,body:request.postDataJSON()});authenticated=true;return route.fulfill({json:{user}});
  }
  if(request.method()!=='GET'){keep(unexpected,{path,method:request.method()});return route.fulfill({status:400,json:{error:'No tutorial setup or job mutation allowed.'}});}
  let value;
  if(path==='/api/auth/me')value={user:authenticated?user:null};
  else if(path==='/api/workspaces')value=[workspaceSummary(work)];else if(path==='/api/workspaces/'+work.id)value=work;
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else{keep(unexpected,{path,method:request.method()});return route.fulfill({status:404,json:{error:'Undeclared first-visit read.'}});}
  if(path==='/api/workspaces/'+work.id)return fulfillPublishedWorkspaceFixture(route,value);
  return route.fulfill({json:value});
 });
 const invitation=page.getByRole('complementary',{name:'Optional task guide invitation',exact:true});
 const guide=page.getByRole('region',{name:'Personalized BioLens tutorial',exact:true});
 const invitationKey='biolens:tutorial-invitation:v1:'+encodeURIComponent(user.id),profileKey='biolens:tutorial:v1:'+encodeURIComponent(user.id);
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  await expect(invitation).toBeVisible();await expect(guide).toHaveCount(0);
  const search=page.getByRole('combobox',{name:'Search genome',exact:true});
  await search.focus();await expect(search).toBeFocused();await expect(invitation).toHaveCount(0);
  await page.keyboard.press('Tab');await expect(invitation).toBeVisible();await expect(guide).toHaveCount(0);
  const automaticBefore=await page.evaluate(()=>localStorage.getItem('biolens:automatic-local:v1'));
  if(response==='opened'){
   await invitation.getByRole('button',{name:'Choose goals',exact:true}).click();await expect(guide).toBeVisible();
   await page.getByRole('button',{name:'Close tutorial window',exact:true}).click();await expect(guide).toHaveCount(0);
   // The invitation invoker is deliberately gone. Return uses the existing
   // current-root fallback, never a disconnected Choose goals node.
   // Original ordinary-surface fallback chooses the visible native control,
   // independent of layout: classic desktop keeps its menubar in Immersive.
   const fallback=page.locator('[aria-label="Workspace menu"]:visible,.studio-menubar summary:visible').first();
   await expect(fallback).toBeFocused();
  }else await invitation.getByRole('button',{name:'Not now',exact:true}).click();
  await expect(invitation).toHaveCount(0);
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),invitationKey)).toEqual({version:1,response});
  expect(await page.evaluate(key=>localStorage.getItem(key),profileKey)).toBe(null);
  expect(await page.evaluate(()=>localStorage.getItem('biolens:automatic-local:v1'))).toBe(automaticBefore);
  await page.reload();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  await expect(invitation).toHaveCount(0);await expect(guide).toHaveCount(0);
  expect(guestPosts).toEqual([{path:'/api/auth/guest',body:{}}]);expect(unexpected).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);expect(work).toEqual(original);
 }finally{await testInfo.attach('bounded-first-visit-diagnostics',{body:JSON.stringify({errors,unexpected,guestPosts,overflow}),contentType:'application/json'});}
});
