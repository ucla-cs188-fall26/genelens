import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {overlaySettingsSnapshot,parseOverlaySettingsId} from '../shared/overlay-settings.js';
import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';

// Actual App and original visibility buttons. Source metadata is SIMULATED;
// no request to these declared public-shape URLs is permitted by the fixture.
// Opaque IDs are read from native DOM, never predicted or injected into App.
for(const layout of ['studio','immersive'])test(`${layout}: long saved hub identities retain distinct exact original controls without source truncation`,async({page})=>{
 const user={id:'overlay-long-'+layout,name:'SIMULATED long source',guest:false,color:'#66dfb1'};
 const origin='https://signal.example.invalid',prefix='/'+'a'.repeat(1300);
 const tracks=[1500,9000].map((length,index)=>{const tail=`/tail-${index}/hub.txt`;return {id:'SIMULATED-long-'+index,label:'SIMULATED identical long signal',kind:'signal',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-provider',sourceTrack:'SIMULATED-provider',hubUrl:origin+prefix+'b'.repeat(length-prefix.length-tail.length)+tail,sourceSample:'SIMULATED-shared-sample',sourceVersion:'SIMULATED-v1',features:[]};});
 expect(tracks.map(track=>new URL(track.hubUrl).pathname.length)).toEqual([1500,9000]);
 expect(tracks[0].hubUrl.slice(0,1024)).toBe(tracks[1].hubUrl.slice(0,1024));expect(tracks[0].hubUrl).not.toBe(tracks[1].hubUrl);
 for(const track of tracks){const url=new URL(track.hubUrl);expect(url.protocol).toBe('https:');expect(url.username).toBe('');expect(url.password).toBe('');expect(url.port).toBe('');expect(track.hubUrl.length).toBeGreaterThan(1024);}
 const loaded=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-long-construct',source:'SIMULATED',start:0,sequence:'ACGT'.repeat(24),tracks:[]}});
 const state=tracks.reduce((value,track)=>applyAction(value,{id:'seed-'+track.id,type:'track',payload:track}),loaded),original=structuredClone(state);
 const work={id:'overlay-long-work-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]};
 const expected=overlaySettingsSnapshot(work.id,state).rows.filter(row=>tracks.some(track=>track.id===row.key));
 expect(expected).toHaveLength(2);expect(expected.every(row=>row.id===null&&!row.unavailableReason)).toBe(true);
 expect(expected[0].role[1].hubUrl).toBe(tracks[0].hubUrl);expect(expected[1].role[1].hubUrl).toBe(tracks[1].hubUrl);
 const errors=[],writes=[],unknown=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){
   const raw=request.postData()||'';if(Buffer.byteLength(raw)>8192)overflow=true;keep(writes,{path,method:request.method(),body:raw.slice(0,8192)});let event;try{event=JSON.parse(raw);}catch{}
   if(path===`/api/workspaces/${work.id}/events`&&request.method()==='POST'&&writes.length===1&&event?.revision===0&&event.type==='overlay'&&typeof event.id==='string'&&event.payload?.key===tracks[1].id&&event.payload.enabled===false){
    const committed={...event,userId:user.id,time:1700000000000,revision:1};work.state=applyAction(work.state,committed);work.events.push(committed);work.revision=1;return route.fulfill({json:{workspace:work}});
   }
   return route.fulfill({status:400,json:{error:'Only one deliberate canonical visibility action is admitted.'}});
  }
  let value;
  if(path==='/api/auth/me')value={user};
  else if(path==='/api/organisms'||path.endsWith('/chromosomes'))value=[];
  else if(path==='/api/workspaces')value=[work];
  else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else if(path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else{keep(unknown,{path,method:request.method()});return route.fulfill({status:404,json:{error:'Undeclared long-source fixture read'}});}
  await fulfillEvidenceFixture(route,value);
 });
 // Any accidental provider/network read is an error, not a hidden live fetch.
 await page.route('https://signal.example.invalid/**',route=>{keep(unknown,{path:'SIMULATED provider URL',method:route.request().method()});return route.abort();});
 const search=page.getByRole('combobox',{name:'Search genome',exact:true}),collection=page.locator('[data-ordinary-surface="collection"]');
 async function command(label,sourceTrack){await search.focus();await page.keyboard.press('Control+k');const dialog=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(dialog).toBeVisible();await dialog.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);const execute=dialog.getByRole('button',{name:label,exact:true});if(sourceTrack){const details=execute.locator('xpath=parent::*').locator(':scope > details'),summary=details.locator(':scope > summary');await expect(details.locator('[data-command-source-fields]')).toHaveCount(0);await summary.focus();await summary.press('Enter');await expect(details).toHaveAttribute('open','');const fields=details.locator('[data-command-source-fields]');await expect(fields).toBeVisible();await expect(fields).toContainText(sourceTrack.hubUrl);await expect(fields).toContainText(sourceTrack.id);await page.keyboard.press('Tab');await expect(fields).toBeFocused();await fields.press('End');await expect.poll(()=>fields.evaluate(node=>node.scrollTop)).toBeGreaterThan(0);await fields.press('Home');await expect.poll(()=>fields.evaluate(node=>node.scrollTop)).toBe(0);expect(writes).toEqual([]);expect(work.state).toEqual(original);await page.keyboard.press('Shift+Tab');await expect(summary).toBeFocused();await summary.press('Enter');await expect(details).not.toHaveAttribute('open','');}await execute.click();await expect(dialog).toHaveCount(0);}
 await page.goto('/');try{await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);}catch(error){error.message+='\nBounded errors: '+JSON.stringify({errors,unknown,overflow});throw error;}
 await command('Open workspace controls');await collection.getByRole('button',{name:'Close workspace controls',exact:true}).click();await expect(collection).toBeHidden();
 const handles=[];
 for(let index=0;index<expected.length;index++){
  await command(expected[index].label,tracks[index]);await expect(collection).toBeVisible();
  // The fixture's saved overlays retain their exact canonical insertion order;
  // this ordinal is not a fallback hunt for whichever visible button can pass.
  const originals=collection.getByRole('button',{name:'SIMULATED identical long signal',exact:true});await expect(originals).toHaveCount(2);
  const button=originals.nth(index);await expect(button).toBeVisible();await expect(button).toBeFocused();await expect(button).toHaveClass(/layer-toggle/);await expect(button).toHaveAttribute('aria-pressed','true');
  const handle=await button.getAttribute('data-settings-control');expect(parseOverlaySettingsId(handle)?.opaque).toBe(true);expect(handle.length).toBeLessThan(128);expect(handles).not.toContain(handle);handles.push(handle);
  expect(writes).toEqual([]);expect(work.state).toEqual(original);expect(work.initial).toEqual(original);expect(work.events).toEqual([]);expect(work.revision).toBe(0);
  if(index===0){await collection.getByRole('button',{name:'Close workspace controls',exact:true}).click();await expect(collection).toBeHidden();}
  else{
   await button.click();await expect(button).toHaveAttribute('aria-pressed','false');await expect.poll(()=>writes.length).toBe(1);
  }
 }
 expect(writes).toHaveLength(1);expect(writes[0].path).toBe(`/api/workspaces/${work.id}/events`);const event=JSON.parse(writes[0].body);expect(event.type).toBe('overlay');expect(event.payload).toEqual({key:tracks[1].id,enabled:false});
 expect(work.state).toEqual({...original,overlays:{...original.overlays,[tracks[1].id]:false}});expect(work.state.tracks.map(track=>track.hubUrl)).toEqual(tracks.map(track=>track.hubUrl));expect(work.initial).toEqual(original);expect(work.events).toHaveLength(1);expect(work.revision).toBe(1);
 expect(errors).toEqual([]);expect(unknown).toEqual([]);expect(overflow).toBe(false);
});
