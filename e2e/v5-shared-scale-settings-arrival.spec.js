import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {evidenceSourceIdentity} from '../shared/evidence-source-identity.js';
import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';

// Actual custom sourceData -> projectEvidenceData -> trackData -> original
// shared controls. Controlled SIMULATED API, not remote progressive retrieval.
// No forced events, synthetic handlers, app-state injection or author servers.
for(const layout of ['studio','immersive'])test(`${layout}: shared scale arrival preserves original selected sources and waits for both explicit save acknowledgements`,async({page})=>{
 const user={id:'shared-scale-arrival-'+layout,name:'SIMULATED shared scale arrival',guest:false,color:'#66dfb1'};
 const tracks=['one','two'].map((key,index)=>({id:'SIMULATED-shared-'+key,label:'SIMULATED identical signal',kind:'signal',type:'bigWig',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-provider',sourceTrack:'SIMULATED-provider',hubUrl:`https://${key}.example.invalid/hub.txt`,sourceSample:'SIMULATED-sample-'+index,sourceVersion:'SIMULATED-v1',units:'SIMULATED shared counts',features:[],status:'complete',scaleLock:[-2,4]}));
 const loaded=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-shared-construct',source:'SIMULATED',start:0,sequence:'ACGT'.repeat(24),tracks:[]}}),state=tracks.reduce((value,track)=>applyAction(value,{id:'seed-'+track.id,type:'track',payload:track}),loaded);
 const makeWork=(id,value)=>({id,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},initial:structuredClone(value),state:value,events:[],revision:0}),work=makeWork('shared-scale-work-'+layout,state),other=makeWork('shared-scale-other-'+layout,loaded),original=structuredClone(state),otherOriginal=structuredClone(other);
 const errors=[],writes=[],unknown=[];let overflow=false;const releases=[],gates=[0,1].map(index=>new Promise(resolve=>{releases[index]=resolve;}));
 const keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route(/^https?:\/\/(?:one|two)\.example\.invalid\//,async route=>{keep(unknown,{path:route.request().url().slice(0,2048),method:route.request().method()});await route.abort('blockedbyclient');});
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){
   const raw=request.postData()||'';if(Buffer.byteLength(raw)>8192)overflow=true;keep(writes,{path,method:request.method(),body:raw.slice(0,8192)});let event;try{event=JSON.parse(raw);}catch{}
   const index=writes.length-1;
   if(request.method()==='POST'&&path===`/api/workspaces/${work.id}/events`&&index<2&&event?.type==='track'&&event.revision===index&&work.revision===index&&typeof event.id==='string'&&event.payload?.id===tracks[index].id&&JSON.stringify(event.payload.scaleLock)===JSON.stringify([-3.25,7.5])){
    await gates[index];const committed={...event,userId:user.id,time:1700000000000+index,revision:index+1};work.state=applyAction(work.state,committed);work.events.push(committed);work.revision=index+1;return route.fulfill({json:{workspace:work}});
   }
   return route.fulfill({status:400,json:{error:'Only the two serial source saves from one explicit original shared Lock are admitted.'}});
  }
  let value;
  if(path==='/api/auth/me')value={user};
  else if(path==='/api/organisms'||path.endsWith('/chromosomes'))value=[];
  else if(path==='/api/workspaces')value=[work,other];
  else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path===`/api/workspaces/${other.id}`)value=other;
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else if(path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else{keep(unknown,{path,method:request.method()});return route.fulfill({status:404,json:{error:'Undeclared shared-scale fixture read'}});}
  await fulfillEvidenceFixture(route,value);
 });
 const search=page.getByRole('combobox',{name:'Search genome',exact:true}),collection=page.locator('[data-ordinary-surface="collection"]');
 const group=collection.getByRole('group',{name:'Shared signal scale · SIMULATED shared counts',exact:true,includeHidden:true});
 let minimum=group.getByRole('spinbutton',{name:'Shared minimum',exact:true,includeHidden:true}),maximum=group.getByRole('spinbutton',{name:'Shared maximum',exact:true,includeHidden:true});
 const display=value=>value.length>256?value.slice(0,256)+'… (full metadata retained)':value;
 const label=(control,track)=>`Shared signal scale ${control} · ${tracks[0].units}`+(track?` · ${track.label} · ${track.id} · ${display(JSON.stringify(['ucsc',evidenceSourceIdentity(track),track.sourceVersion]))}`:'');
 async function palette(query){await search.focus();await page.keyboard.press('Control+k');const dialog=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(dialog).toBeVisible();await dialog.getByRole('searchbox',{name:'Search commands',exact:true}).fill(query);return dialog;}
 async function command(name){const dialog=await palette(name);await dialog.getByRole('button',{name,exact:true}).click();await expect(dialog).toHaveCount(0);}
 try{
  await page.goto('/');try{await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);}catch(error){error.message+='\nBounded errors: '+JSON.stringify({errors,unknown,overflow});throw error;}
  await command('Open workspace controls');await collection.getByRole('button',{name:'Close workspace controls',exact:true}).click();await expect(collection).toBeHidden();
  await command(label('select',tracks[0]));await expect(group).toBeVisible();const initialCheckboxes=group.getByRole('checkbox',{name:tracks[0].label,exact:true});await expect(initialCheckboxes).toHaveCount(2);
  // Fixture canonical insertion order, not a forced/hunted source. Exact command
  // must focus that original member before we retain its opaque DOM registration.
  await expect(initialCheckboxes.nth(0)).toBeFocused();await expect(initialCheckboxes.nth(0)).not.toBeChecked();await expect(initialCheckboxes.nth(1)).not.toBeChecked();
  const firstId=await initialCheckboxes.nth(0).getAttribute('data-settings-control');expect(firstId).toMatch(/^settings\.layers\.signal-scale:/);const first=group.locator(`[data-settings-control="${firstId}"]`),originalFirst=await first.elementHandle();
  expect(writes).toEqual([]);expect(work.state).toEqual(original);await first.click();await expect(first).toBeChecked();
  await command(label('select',tracks[1]));await expect(initialCheckboxes.nth(1)).toBeFocused();await expect(initialCheckboxes.nth(1)).not.toBeChecked();await expect(first).toBeChecked();
  const secondId=await initialCheckboxes.nth(1).getAttribute('data-settings-control');expect(secondId).not.toBe(firstId);const second=group.locator(`[data-settings-control="${secondId}"]`),originalSecond=await second.elementHandle();await second.click();await expect(second).toBeChecked();
  await command(label('minimum'));await expect(minimum).toBeVisible();await expect(minimum).toBeFocused();
  // Native disabled guidance is rendered inside the original label. Retain exact
  // admitted field registrations, not a role-name locator that changes pending.
  const minimumId=await minimum.getAttribute('data-settings-control'),maximumId=await maximum.getAttribute('data-settings-control');expect(minimumId).toMatch(/^settings\.layers\.signal-scale:/);expect(maximumId).toMatch(/^settings\.layers\.signal-scale:/);expect(maximumId).not.toBe(minimumId);minimum=group.locator(`[data-settings-control="${minimumId}"]`);maximum=group.locator(`[data-settings-control="${maximumId}"]`);
  await minimum.fill('-3.25');await maximum.fill('7.50');const originalMinimum=await minimum.elementHandle(),originalMaximum=await maximum.elementHandle();
  const sharedDetails=minimum.locator('xpath=ancestor::details[1]');await expect(sharedDetails).toHaveAttribute('open','');await sharedDetails.locator(':scope > summary').click();await expect(sharedDetails).not.toHaveAttribute('open','');
  await collection.getByRole('button',{name:'Close workspace controls',exact:true}).click();await expect(collection).toBeHidden();await command(label('maximum'));await expect(maximum).toBeVisible();await expect(maximum).toBeFocused();await expect(minimum).toHaveValue('-3.25');await expect(maximum).toHaveValue('7.50');await expect(first).toBeChecked();await expect(second).toBeChecked();
  expect(await minimum.evaluate((node,old)=>node===old,originalMinimum)).toBe(true);expect(await maximum.evaluate((node,old)=>node===old,originalMaximum)).toBe(true);expect(writes).toEqual([]);expect(work.state).toEqual(original);
  await group.getByRole('button',{name:'Lock selected tracks together',exact:true}).click();await expect.poll(()=>writes.length).toBe(1);await expect(minimum).toBeDisabled();await expect(maximum).toBeDisabled();await expect(first).toBeDisabled();await expect(second).toBeDisabled();expect(work.revision).toBe(0);expect(work.state).toEqual(original);
  await command(label('maximum'));await expect(maximum).not.toBeFocused();await expect(search).toBeFocused();await expect(maximum).toHaveValue('7.50');expect(writes).toHaveLength(1);
  releases[0]();await expect.poll(()=>writes.length).toBe(2);await expect.poll(()=>work.revision).toBe(1);await expect(maximum).toBeDisabled();await expect(maximum).not.toBeFocused();await expect(search).toBeFocused();await expect(minimum).toHaveValue('-3.25');await expect(maximum).toHaveValue('7.50');await expect(first).toBeChecked();await expect(second).toBeChecked();
  expect(await maximum.evaluate((node,old)=>node===old,originalMaximum)).toBe(true);expect(work.state.tracks.find(track=>track.id===tracks[0].id).scaleLock).toEqual([-3.25,7.5]);expect(work.state.tracks.find(track=>track.id===tracks[1].id).scaleLock).toEqual([-2,4]);expect(work.state.sequence).toBe(original.sequence);
  releases[1]();await expect(maximum).toBeEnabled();await expect(maximum).toBeFocused();await expect(minimum).toHaveValue('-3.25');await expect(maximum).toHaveValue('7.50');await expect(first).toBeChecked();await expect(second).toBeChecked();
  expect(await first.evaluate((node,old)=>node===old,originalFirst)).toBe(true);expect(await second.evaluate((node,old)=>node===old,originalSecond)).toBe(true);expect(await maximum.evaluate((node,old)=>node===old,originalMaximum)).toBe(true);
  expect(work.events).toHaveLength(2);expect(work.revision).toBe(2);expect(writes).toHaveLength(2);const events=writes.map(write=>JSON.parse(write.body));expect(new Set(events.map(event=>event.id)).size).toBe(2);
  events.forEach((event,index)=>{expect(event.type).toBe('track');expect(event.revision).toBe(index);expect(event.payload).toEqual({...original.tracks.find(track=>track.id===tracks[index].id),scaleLock:[-3.25,7.5]});});
  const expectedScale=track=>({...track,scaleLock:[-3.25,7.5]});expect(work.state).toEqual({...original,tracks:original.tracks.map(expectedScale),trackIntents:original.trackIntents.map(expectedScale)});expect(work.initial).toEqual(original);
  await collection.getByRole('combobox',{name:'Select workspace',exact:true}).selectOption(other.id);await expect(collection.getByRole('combobox',{name:'Select workspace',exact:true})).toHaveValue(other.id);await expect.poll(()=>originalMaximum.evaluate(node=>node.isConnected)).toBe(false);
  const dialog=await palette(label('maximum'));await expect(dialog.getByRole('button',{name:label('maximum'),exact:true})).toHaveCount(0);await page.keyboard.press('Escape');expect(writes).toHaveLength(2);expect(other).toEqual(otherOriginal);expect(work.state.sequence).toBe(original.sequence);expect(work.state.selection).toEqual(original.selection);expect(errors).toEqual([]);expect(unknown).toEqual([]);expect(overflow).toBe(false);
 }finally{for(const release of releases)release();}
});
