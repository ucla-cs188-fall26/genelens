import {test,expect} from '@playwright/test';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {initialState,applyAction} from '../shared/model.js';
import data from '../shared/jaspar-vertebrates-2026-data.js';
import {parseJaspar,JASPAR_LIBRARY} from '../shared/jaspar-library.js';
import {JASPAR_PRESET} from '../shared/jaspar-core-preset.js';
import {profileSettingsId} from '../shared/profile-settings.js';
import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';

// Native App/palette/original checkbox; controlled SIMULATED API only. Browser
// independently verifies the shipped catalog through its unchanged loader.
// No model/server starts, downloaded data, injected focus/change or query rewrite.
for(const layout of ['studio','immersive'])test(`${layout}: exact verified profile arrival preserves catalog draft and only explicit checkbox changes selection`,async({page})=>{
 const bytes=gunzipSync(Buffer.from(data.gzipBase64,'base64'));
 expect(createHash('sha256').update(bytes).digest('hex')).toBe(data.sha256);
 expect(bytes.byteLength).toBe(data.byteLength);
 const motifs=parseJaspar(bytes.toString('utf8'));expect(motifs).toHaveLength(1019);
 const target=motifs[75],selected=JASPAR_PRESET.map(row=>row.id);
 expect(target.supported).toBe(true);expect(selected).not.toContain(target.id);
 const id=profileSettingsId(data.sha256,target.id),label=`JASPAR ${target.id} · ${target.name} selection`;
 const user={id:'profile-arrival-'+layout,name:'SIMULATED profile arrival',guest:false,color:'#66dfb1'},state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED-profile-construct',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}}),original=structuredClone(state);
 const work={id:'profile-arrival-work-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]},errors=[],writes=[],unknown=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,layout,collection,selected})=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false,collection,profileIds:selected}));
 },{actor:user.id,layout,collection:JASPAR_LIBRARY.id,selected});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){
   const body=request.postData()||'';if(Buffer.byteLength(body)>8192)overflow=true;
   keep(writes,{path,method:request.method(),body:body.slice(0,8192)});
   return route.fulfill({status:400,json:{error:'No API mutation is admitted by profile presentation.'}});
  }
  let response;
  if(path==='/api/auth/me')response={user};
  else if(path==='/api/organisms'||path.endsWith('/chromosomes'))response=[];
  else if(path==='/api/workspaces')response=[work];
  else if(path===`/api/workspaces/${work.id}`)response=work;
  else if(path.endsWith('/computation-policies'))response={policies:[],runs:[]};
  else if(path.endsWith('/models')||path.includes('/alphafold/'))response=[];
  else{keep(unknown,{path,method:request.method()});return route.fulfill({status:404,json:{error:'Undeclared profile fixture read'}});}
  await fulfillEvidenceFixture(route,response);
 });
 const search=page.getByRole('combobox',{name:'Search genome',exact:true}),analysis=page.getByRole('region',{name:'Automatic local analysis',exact:true});
 const catalog=analysis.locator('details').filter({has:page.locator('summary').filter({hasText:/^Choose regulatory profiles/})});
 const rows=()=>catalog.locator('ul > li'),query=()=>catalog.getByRole('textbox',{name:'Find JASPAR profiles',exact:true});
 async function command(name){
  await search.focus();await page.keyboard.press('Control+k');
  const dialog=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(dialog).toBeVisible();
  await dialog.getByRole('searchbox',{name:'Search commands',exact:true}).fill(name);
  await dialog.getByRole('button',{name,exact:true}).click();await expect(dialog).toHaveCount(0);
 }
 const preferences=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('biolens:automatic-local:v1')));
 async function unchangedSelection(){expect((await preferences()).profileIds).toEqual(selected);expect((await preferences()).paused).toBe(true);}
 async function exactArrival(){
  await command(label);const checkbox=catalog.locator(`[data-settings-control="${id}"]`);
  await expect(catalog).toBeVisible();await expect(catalog).toHaveAttribute('open','');await expect(checkbox).toHaveCount(1);
  await expect(rows()).toHaveCount(40);await expect(checkbox).toBeVisible();await expect(checkbox).toBeFocused();await expect(checkbox).not.toBeChecked();
  await expect(catalog.getByRole('status')).toContainText(`Showing requested ${target.id}`);
  await expect(catalog.getByRole('status')).toContainText('No profile was selected by arrival.');
  await unchangedSelection();return checkbox;
 }
 await page.goto('/');try{await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);}catch(error){error.message+='\nBounded errors: '+JSON.stringify({errors,unknown,overflow});throw error;}
 await command('Find JASPAR profiles');await expect(query()).toBeFocused();
 await expect(catalog).toContainText(`Verified 1019/1019 profiles · SHA-256 ${data.sha256}`);await expect(rows()).toHaveCount(40);
 await catalog.getByRole('button',{name:'Next profiles',exact:true}).click();await catalog.getByRole('button',{name:'Next profiles',exact:true}).click();
 await expect(rows().first()).toContainText(motifs[80].id);
 const savedRows=await rows().allTextContents();await exactArrival();
 await command('Find JASPAR profiles');await expect(query()).toBeFocused();await expect(rows().first()).toContainText(motifs[80].id);expect(await rows().allTextContents()).toEqual(savedRows);
 const savedQuery='SIMULATED-no-catalog-match';await query().fill(savedQuery);await expect(rows()).toHaveCount(0);
 await exactArrival();await expect(query()).toHaveValue(savedQuery);
 await command('Find JASPAR profiles');await expect(query()).toHaveValue(savedQuery);await expect(query()).toBeFocused();await expect(rows()).toHaveCount(0);
 const checkbox=await exactArrival();await expect(query()).toHaveValue(savedQuery);
 // One deliberate native checkbox action, not arrival or a synthetic change.
 await checkbox.click();await expect(checkbox).toBeChecked();expect((await preferences()).profileIds).toEqual([...selected,target.id]);
 expect((await preferences()).paused).toBe(true);expect(work.state).toEqual(original);expect(work.initial).toEqual(original);expect(work.events).toEqual([]);expect(work.revision).toBe(0);
 expect(overflow).toBe(false);expect(errors).toEqual([]);expect(unknown).toEqual([]);expect(writes).toEqual([]);
});
