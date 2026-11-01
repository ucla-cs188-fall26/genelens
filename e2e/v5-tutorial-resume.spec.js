import {workspaceSummary} from '../server/workspace-summary.js';
import {fulfillPublishedWorkspaceFixture} from './helpers/published-workspace-fixture.js';
import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

// Actual App/menu/TutorialWindow and native controls; controlled account/API.
// Not first-visit invitation, live authentication transition or setup acceptance.
for(const layout of ['studio','immersive'])test(`${layout}: tutorial resumes exact saved reading step after reload without applying setup`,async({page},testInfo)=>{
 const user={id:'tutorial-resume-'+layout,name:'SIMULATED tutorial reader',guest:false,color:'#66dfb1'};
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-tutorial',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 const work={id:'tutorial-resume-work-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]},original=structuredClone(work);
 const errors=[],writes=[],unknown=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};
 const profileKey=`biolens:tutorial:v1:${encodeURIComponent(user.id)}`,foreignKey='biolens:tutorial:v1:SIMULATED-other-account';
 const foreign=JSON.stringify({version:1,level:'beginner',goals:['research'],layout:'keep',status:'skipped'});
 await page.addInitScript(({actor,id,layout,foreignKey,foreign})=>{
  if(!localStorage.getItem('SIMULATED-tutorial-fixture-seeded')){
   localStorage.setItem('biolens:hints-dismissed','1');
   localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
   localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
   localStorage.setItem(foreignKey,foreign);localStorage.setItem('SIMULATED-tutorial-fixture-seeded','1');
  }
 },{actor:user.id,id:work.id,layout,foreignKey,foreign});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){keep(writes,{path,method:request.method(),bytes:Buffer.byteLength(request.postData()||'')});return route.fulfill({status:400,json:{error:'Tutorial reading must not mutate or submit.'}});}
  let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[workspaceSummary(work)];else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared tutorial fixture read'}});}
  if(path===`/api/workspaces/${work.id}`)return fulfillPublishedWorkspaceFixture(route,value);
  return route.fulfill({json:value});
 });
 const guide=page.getByRole('region',{name:'Personalized BioLens tutorial',exact:true});
 async function openFromPalette(){
  const invoker=page.getByRole('combobox',{name:'Search genome',exact:true});await invoker.focus();const literalInvoker=await invoker.elementHandle();await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(palette).toBeVisible();
  await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill('Personalized tutorial');
  await palette.getByRole('button',{name:'Personalized tutorial',exact:true}).click();await expect(palette).toHaveCount(0);await expect(guide).toBeVisible();
  return literalInvoker;
 }
 const readPreferences=()=>page.evaluate(({actor,id})=>({layout:localStorage.getItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id)),automatic:localStorage.getItem('biolens:automatic-local:v1')}),{actor:user.id,id:work.id});
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  const presentation=await readPreferences();const invoker=await openFromPalette();
  await guide.getByRole('radio',{name:'Advanced',exact:true}).check();
  await guide.getByRole('checkbox',{name:'Edit DNA and inspect consequences',exact:true}).check();
  await guide.getByRole('button',{name:'Preview setup',exact:true}).click();
  await guide.getByRole('button',{name:'Read guide without applying setup',exact:true}).click();
  await expect(guide.getByRole('heading',{name:'Resolve the editing target',exact:true})).toBeVisible();
  await guide.getByRole('button',{name:'Next step',exact:true}).click();
  await expect(guide.getByRole('heading',{name:'Edit and inspect',exact:true})).toBeVisible();
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),profileKey);
  expect(saved).toEqual({version:1,level:'advanced',goals:['edit'],layout:'keep',status:'started',progress:{stepId:'edit-1',completedStepIds:['edit-0']}});
  await guide.getByRole('button',{name:'Close tutorial',exact:true}).click();await expect(guide).toHaveCount(0);
  await expect.poll(()=>invoker.evaluate(node=>document.activeElement===node)).toBe(true);
  await page.reload();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(guide).toHaveCount(0);
  await openFromPalette();await guide.getByRole('button',{name:'Resume guide',exact:true}).click();
  await expect(guide.getByRole('heading',{name:'Edit and inspect',exact:true})).toBeVisible();await expect(guide).toContainText('Step 2 of 5');
  // Opening the actual palette command intentionally remembers its focused
  // aria-label. Permit exactly that metadata change, not tutorial setup changes.
  const expectedLayout=JSON.parse(presentation.layout);
  expectedLayout.arrangements[layout].lastFocus={kind:'label',value:'Personalized tutorial'};
  const resumedPreferences=await readPreferences();
  expect(JSON.parse(resumedPreferences.layout)).toEqual(expectedLayout);
  expect(resumedPreferences.automatic).toBe(presentation.automatic);
  expect(await page.evaluate(key=>localStorage.getItem(key),foreignKey)).toBe(foreign);
  expect(work).toEqual(original);expect(writes).toEqual([]);expect(unknown).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-tutorial-resume-diagnostics',{body:JSON.stringify({errors,writes,unknown,overflow}),contentType:'application/json'});}
});
