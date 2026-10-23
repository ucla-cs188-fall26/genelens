import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {evidenceSourceIdentity} from '../shared/evidence-source-identity.js';
import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';

// Actual App custom sourceData -> projectEvidenceData -> trackData -> original
// fields. This does not pretend to exercise remote progressive retrieval.
// Controlled SIMULATED API; no provider reads, app-state/event/focus injection,
// server starts, synthetic handlers, deadline changes or forced clicks.
for(const layout of ['studio','immersive'])test(`${layout}: exact original scale fields preserve drafts and pending arrival until one explicit source save`,async({page})=>{
 const user={id:'scale-arrival-'+layout,name:'SIMULATED scale arrival',guest:false,color:'#66dfb1'};
 const tracks=['one','two'].map((key,index)=>({id:'SIMULATED-scale-'+key,label:'SIMULATED identical signal',kind:'signal',type:'bigWig',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-provider',sourceTrack:'SIMULATED-provider',hubUrl:`https://${key}.example.invalid/hub.txt`,sourceSample:'SIMULATED-sample-'+index,sourceVersion:'SIMULATED-v1',units:'SIMULATED units',features:[],status:'complete',scaleLock:[-2,4]}));
 const loaded=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-scale-construct',source:'SIMULATED',start:0,sequence:'ACGT'.repeat(24),tracks:[]}}),state=tracks.reduce((state,track)=>applyAction(state,{id:'seed-'+track.id,type:'track',payload:track}),loaded);
 const makeWork=(id,state)=>({id,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},initial:structuredClone(state),state,events:[],revision:0}),work=makeWork('scale-arrival-work-'+layout,state),other=makeWork('scale-arrival-other-'+layout,loaded),original=structuredClone(state),otherOriginal=structuredClone(other);
 const errors=[],writes=[],unknown=[];let overflow=false,releaseSave;const saveGate=new Promise(resolve=>{releaseSave=resolve;});
 const keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){
   const raw=request.postData()||'';if(Buffer.byteLength(raw)>8192)overflow=true;keep(writes,{path,method:request.method(),body:raw.slice(0,8192)});let event;try{event=JSON.parse(raw);}catch{}
   if(request.method()==='POST'&&path===`/api/workspaces/${work.id}/events`&&writes.length===1&&event?.type==='track'&&event.revision===0&&typeof event.id==='string'&&event.payload?.id===tracks[1].id&&JSON.stringify(event.payload.scaleLock)===JSON.stringify([-3.25,7.5])){
    await saveGate;const committed={...event,userId:user.id,time:1700000000000,revision:1};work.state=applyAction(work.state,committed);work.events.push(committed);work.revision=1;return route.fulfill({json:{workspace:work}});
   }
   return route.fulfill({status:400,json:{error:'Only the deliberate original second-source scale save is admitted.'}});
  }
  let value;
  if(path==='/api/auth/me')value={user};
  else if(path==='/api/organisms'||path.endsWith('/chromosomes'))value=[];
  else if(path==='/api/workspaces')value=[work,other];
  else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path===`/api/workspaces/${other.id}`)value=other;
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else if(path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else{keep(unknown,{path,method:request.method()});return route.fulfill({status:404,json:{error:'Undeclared scale fixture read'}});}
  await fulfillEvidenceFixture(route,value);
 });
 const search=page.getByRole('combobox',{name:'Search genome',exact:true}),collection=page.locator('[data-ordinary-surface="collection"]'),target=tracks[1];
 const field=(track,control)=>collection.getByRole('spinbutton',{name:`${track.id} scale ${control}`,exact:true,includeHidden:true});
 const display=value=>value.length>256?value.slice(0,256)+'… (full metadata retained)':value;
 const label=(track,control)=>`Signal scale ${control} · ${track.label} · ${track.id} · ${display(JSON.stringify(['ucsc',evidenceSourceIdentity(track),track.sourceVersion]))}`;
 async function palette(query){await search.focus();await page.keyboard.press('Control+k');const dialog=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(dialog).toBeVisible();await dialog.getByRole('searchbox',{name:'Search commands',exact:true}).fill(query);return dialog;}
 async function command(name){const dialog=await palette(name);await dialog.getByRole('button',{name,exact:true}).click();await expect(dialog).toHaveCount(0);}
 try{
  await page.goto('/');try{await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);}catch(error){error.message+='\nBounded errors: '+JSON.stringify({errors,unknown,overflow});throw error;}
  await command('Open workspace controls');await collection.getByRole('button',{name:'Close workspace controls',exact:true}).click();await expect(collection).toBeHidden();
  await command(label(tracks[0],'minimum'));await expect(field(tracks[0],'minimum')).toBeVisible();await expect(field(tracks[0],'minimum')).toBeFocused();expect(writes).toEqual([]);expect(work.state).toEqual(original);
  await command(label(target,'minimum'));const minimum=field(target,'minimum'),maximum=field(target,'maximum');await expect(minimum).toBeFocused();
  const sourceDetails=minimum.locator('xpath=ancestor::details[1]');await expect(sourceDetails).toHaveAttribute('open','');
  await minimum.fill('-3.25');await maximum.fill('7.50');const originalMinimum=await minimum.elementHandle(),originalMaximum=await maximum.elementHandle();
  await sourceDetails.locator(':scope > summary').click();await expect(sourceDetails).not.toHaveAttribute('open','');
  await collection.getByRole('button',{name:'Close workspace controls',exact:true}).click();await expect(collection).toBeHidden();
  await command(label(target,'maximum'));await expect(maximum).toBeVisible();await expect(maximum).toBeFocused();await expect(minimum).toHaveValue('-3.25');await expect(maximum).toHaveValue('7.50');
  expect(await minimum.evaluate((node,old)=>node===old,originalMinimum)).toBe(true);expect(await maximum.evaluate((node,old)=>node===old,originalMaximum)).toBe(true);expect(writes).toEqual([]);expect(work.state).toEqual(original);
  const lock=sourceDetails.getByRole('button',{name:'Lock scale',exact:true});await lock.click();await expect.poll(()=>writes.length).toBe(1);await expect(minimum).toBeDisabled();await expect(maximum).toBeDisabled();
  expect(work.revision).toBe(0);expect(work.events).toEqual([]);expect(work.state).toEqual(original);
  await command(label(target,'maximum'));await expect(maximum).not.toBeFocused();await expect(search).toBeFocused();await expect(minimum).toHaveValue('-3.25');await expect(maximum).toHaveValue('7.50');expect(writes).toHaveLength(1);
  // No timers/forced events: complete the one admitted actual HTTP response.
  releaseSave();await expect(maximum).toBeEnabled();await expect(maximum).toBeFocused();await expect(minimum).toHaveValue('-3.25');await expect(maximum).toHaveValue('7.50');
  expect(work.events).toHaveLength(1);expect(work.revision).toBe(1);const event=JSON.parse(writes[0].body);expect(event.type).toBe('track');expect(event.payload).toEqual({...original.tracks.find(track=>track.id===target.id),scaleLock:[-3.25,7.5]});
  const expectedScale=track=>track.id===target.id?{...track,scaleLock:[-3.25,7.5]}:track;
  expect(work.state).toEqual({...original,tracks:original.tracks.map(expectedScale),trackIntents:original.trackIntents.map(expectedScale)});expect(work.initial).toEqual(original);
  // Actual document/source retirement, not invoking a disconnected callback.
  await collection.getByRole('combobox',{name:'Select workspace',exact:true}).selectOption(other.id);await expect(collection.getByRole('combobox',{name:'Select workspace',exact:true})).toHaveValue(other.id);await expect.poll(()=>originalMaximum.evaluate(node=>node.isConnected)).toBe(false);
  const dialog=await palette(label(target,'maximum'));await expect(dialog.getByRole('button',{name:label(target,'maximum'),exact:true})).toHaveCount(0);await page.keyboard.press('Escape');
  expect(writes).toHaveLength(1);expect(other).toEqual(otherOriginal);expect(work.state.sequence).toBe(original.sequence);expect(work.state.selection).toEqual(original.selection);expect(errors).toEqual([]);expect(unknown).toEqual([]);expect(overflow).toBe(false);
 }finally{releaseSave();}
});
