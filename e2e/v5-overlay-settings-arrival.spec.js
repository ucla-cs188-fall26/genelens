import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {overlaySettingsSnapshot} from '../shared/overlay-settings.js';
import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';

// Actual App/palette/original button, controlled SIMULATED saved metadata only.
// No live provider access, injected focus/change or application-state writes.
// Current actor admission and document/source retirement are exercised here;
// account ABA itself remains the separate actual App mounted guard proof.
// Valid metadata exceeding the current exact-ID format is NOT covered or
// certified unavailable by these bounded fixtures; full-route parity stays open.
for(const layout of ['studio','immersive'])test(`${layout}: exact saved overlay arrival distinguishes same-name sources and only the original button changes visibility`,async({page})=>{
 const user={id:'overlay-arrival-'+layout,name:'SIMULATED overlay arrival',guest:false,color:'#66dfb1'};
 const tracks=['one','two'].map((key,index)=>({id:'SIMULATED-overlay-'+key,label:'SIMULATED identical signal',kind:'signal',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-row',sourceTrack:'SIMULATED-shared-provider',hubUrl:`https://${key}.example.invalid/hub.txt`,sourceSample:'SIMULATED-sample-'+index,sourceVersion:'SIMULATED-version-1',features:[]}));
 const loaded=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-overlay-construct',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 const state=tracks.reduce((state,track)=>applyAction(state,{id:'seed-'+track.id,type:'track',payload:track}),loaded);
 const makeWork=(id,state)=>({id,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]});
 const work=makeWork('overlay-arrival-work-'+layout,state),other=makeWork('overlay-arrival-other-'+layout,loaded),original=structuredClone(state),otherOriginal=structuredClone(other);
 const targetRows=overlaySettingsSnapshot(work.id,state).rows.filter(row=>tracks.some(track=>track.id===row.key));
 expect(targetRows).toHaveLength(2);expect(targetRows[0].id).not.toBe(targetRows[1].id);expect(targetRows.every(row=>!row.unavailableReason)).toBe(true);
 const errors=[],writes=[],unknown=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){
   const raw=request.postData()||'';if(Buffer.byteLength(raw)>8192)overflow=true;
   keep(writes,{path,method:request.method(),body:raw.slice(0,8192)});
   let event;try{event=JSON.parse(raw);}catch{}
   if(path===`/api/workspaces/${work.id}/events`&&request.method()==='POST'&&writes.length===1&&event?.type==='overlay'&&event.revision===0&&event.payload?.key===tracks[1].id&&event.payload.enabled===false&&typeof event.id==='string'){
    const committed={...event,userId:user.id,time:1700000000000,revision:1};
    work.state=applyAction(work.state,committed);work.events.push(committed);work.revision=1;
    return route.fulfill({json:{workspace:work}});
   }
   return route.fulfill({status:400,json:{error:'Only the exact deliberate original overlay action is admitted.'}});
  }
  let value;
  if(path==='/api/auth/me')value={user};
  else if(path==='/api/organisms'||path.endsWith('/chromosomes'))value=[];
  else if(path==='/api/workspaces')value=[work,other];
  else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path===`/api/workspaces/${other.id}`)value=other;
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else if(path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else{keep(unknown,{path,method:request.method()});return route.fulfill({status:404,json:{error:'Undeclared overlay fixture read'}});}
  await fulfillEvidenceFixture(route,value);
 });
 const search=page.getByRole('combobox',{name:'Search genome',exact:true}),collection=page.locator('[data-ordinary-surface="collection"]');
 async function palette(query){await search.focus();await page.keyboard.press('Control+k');const dialog=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(dialog).toBeVisible();await dialog.getByRole('searchbox',{name:'Search commands',exact:true}).fill(query);return dialog;}
 async function arrive(row){
  const dialog=await palette(row.label);await dialog.getByRole('button',{name:row.label,exact:true}).click();await expect(dialog).toHaveCount(0);
  const button=collection.locator(`[data-settings-control="${row.id}"]`);
  await expect(collection).toBeVisible();await expect(button).toHaveCount(1);await expect(button).toBeVisible();await expect(button).toBeFocused();await expect(button).toHaveClass(/layer-toggle/);await expect(button).toHaveAttribute('aria-pressed','true');
  expect(writes).toEqual([]);expect(work.state).toEqual(original);return button;
 }
 await page.goto('/');try{await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);}catch(error){error.message+='\nBounded errors: '+JSON.stringify({errors,unknown,overflow});throw error;}
 // Explicitly hide Collection before each arrival in both layouts.
 let dialog=await palette('Open workspace controls');await dialog.getByRole('button',{name:'Open workspace controls',exact:true}).click();
 await collection.getByRole('button',{name:'Close workspace controls',exact:true}).click();await expect(collection).toBeHidden();
 dialog=await palette('SIMULATED identical signal');
 for(const row of targetRows)await expect(dialog.getByRole('button',{name:row.label,exact:true})).toBeVisible();
 await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);expect(writes).toEqual([]);
 await arrive(targetRows[0]);await collection.getByRole('button',{name:'Close workspace controls',exact:true}).click();await expect(collection).toBeHidden();
 const target=await arrive(targetRows[1]),retired=await target.elementHandle();
 expect(await collection.getByRole('button',{name:'SIMULATED identical signal',exact:true}).count()).toBe(2);
 // Exactly one genuine native click on the SAME original button.
 await target.click();await expect(target).toHaveAttribute('aria-pressed','false');
 await expect.poll(()=>writes.length).toBe(1);const event=JSON.parse(writes[0].body);
 expect(writes[0].path).toBe(`/api/workspaces/${work.id}/events`);expect(event.type).toBe('overlay');expect(event.payload).toEqual({key:tracks[1].id,enabled:false});
 expect(work.state).toEqual({...original,overlays:{...original.overlays,[tracks[1].id]:false}});expect(work.initial).toEqual(original);expect(work.events).toHaveLength(1);expect(work.revision).toBe(1);
 // Supported native workspace change retires the source/document target. Do not
 // invoke a retained handler or synthesize an event on the disconnected node.
 await collection.getByRole('combobox',{name:'Select workspace',exact:true}).selectOption(other.id);
 await expect(collection.getByRole('combobox',{name:'Select workspace',exact:true})).toHaveValue(other.id);
 await expect.poll(()=>retired.evaluate(node=>node.isConnected)).toBe(false);
 dialog=await palette(targetRows[1].label);await expect(dialog.getByRole('button',{name:targetRows[1].label,exact:true})).toHaveCount(0);await page.keyboard.press('Escape');
 expect(writes).toHaveLength(1);expect(other).toEqual(otherOriginal);expect(work.state.sequence).toBe(original.sequence);expect(work.state.selection).toEqual(original.selection);expect(work.state.tracks).toEqual(original.tracks);
 expect(overflow).toBe(false);expect(errors).toEqual([]);expect(unknown).toEqual([]);
});
