import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {evidenceSourceIdentity} from '../shared/evidence-source-identity.js';
import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';
import {expectReadableRotation} from './helpers/rotation-layout-assertions.js';

// Actual original ScaleControl -> canonical event ACK -> History; original
// settings command -> actual grouped reason. Controlled SIMULATED API only.
for(const layout of ['studio','immersive'])test(`${layout}: recorded scale History and replay navigation explanations stay truthful and keyboard reachable`,async({page},testInfo)=>{
 const user={id:'SIMULATED-history-truth-'+layout,name:'SIMULATED History owner',guest:false};
 const track={id:'SIMULATED-history-signal',label:'SIMULATED recorded signal',source:'UCSC',sourceVersion:'SIMULATED-v1',assembly:'hg38',catalogId:'SIMULATED-provider',sourceTrack:'SIMULATED-provider',hubUrl:'https://history.example.invalid/hub.txt',type:'bigWig',kind:'signal',units:'SIMULATED units',features:[],status:'complete',scaleLock:[-2,2]};
 const initial=applyAction(applyAction(initialState(),{id:'SIMULATED-seed-load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-history',source:'SIMULATED',start:0,sequence:'ACGT'.repeat(24),tracks:[]}}),{id:'SIMULATED-seed-track',type:'track',payload:track});
 const work={id:'SIMULATED-history-truth-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},initial:structuredClone(initial),state:structuredClone(initial),events:[],revision:0},original=structuredClone(work),reads=[],writes=[],errors=[],unknown=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length>=64)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){
   const raw=request.postData()||'';if(Buffer.byteLength(raw)>8192)overflow=true;keep(writes,{path,method:request.method(),body:raw.slice(0,8192)});let action;try{action=JSON.parse(raw);}catch{}
   const ordinal=writes.length,expectedScale=ordinal===1?[-4,4]:null,validScale=ordinal<=2&&action?.type==='track'&&JSON.stringify(action.payload)===JSON.stringify({...work.state.tracks[0],scaleLock:expectedScale}),validHistory=ordinal===3&&action?.type==='view'&&JSON.stringify(action.payload)===JSON.stringify({panel:'history'});
   if(request.method()==='POST'&&path===`/api/workspaces/${work.id}/events`&&action?.revision===work.revision&&typeof action.id==='string'&&(validScale||validHistory)){
    const event={...action,revision:work.revision+1,userId:user.id,userName:user.name,time:1700000000000+ordinal};work.state=applyAction(work.state,event);work.events.push(event);work.revision++;return route.fulfill({json:{workspace:work,event}});
   }
   return route.fulfill({status:400,json:{error:'Only two deliberate source scale saves and one explicit History view are admitted.'}});
  }
  keep(reads,path);let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared History fixture read'}});}
  return fulfillEvidenceFixture(route,value);
 });
 const search=page.getByRole('combobox',{name:'Search genome',exact:true});
 async function command(label){await search.focus();await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();await expect(palette).toHaveCount(0);}
 const display=value=>value.length>256?value.slice(0,256)+'… (full metadata retained)':value;
 const scaleLabel=`Signal scale minimum · ${track.label} · ${track.id} · ${display(JSON.stringify(['ucsc',evidenceSourceIdentity(track),track.sourceVersion]))}`;
 try{
  await page.goto('/');try{await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);}catch(error){error.message+='\nBounded diagnostics: '+JSON.stringify({errors,unknown,overflow});throw error;}
  await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await testInfo.attach('history-initial-live-viewport',{body:await page.screenshot({path:testInfo.outputPath('history-initial-live-viewport.png')}),contentType:'image/png'});
  await command(scaleLabel);const collection=page.locator('[data-ordinary-surface="collection"]'),minimum=collection.getByRole('spinbutton',{name:track.id+' scale minimum',exact:true}),maximum=collection.getByRole('spinbutton',{name:track.id+' scale maximum',exact:true});await expect(minimum).toBeFocused();expect(writes).toEqual([]);
  await minimum.fill('-4');await maximum.fill('4');const source=minimum.locator('xpath=ancestor::details[1]');await source.getByRole('button',{name:'Lock scale',exact:true}).click();await expect(minimum).toBeEnabled();await expect.poll(()=>work.revision).toBe(1);expect(work.events[0].payload.scaleLock).toEqual([-4,4]);
  await source.getByRole('button',{name:'Automatic scale',exact:true}).click();await expect(minimum).toBeEnabled();await expect.poll(()=>work.revision).toBe(2);expect(work.events[1].payload.scaleLock).toBe(null);
  await command('History & replay');await expect.poll(()=>work.revision).toBe(3);const history=page.locator('.history-panel');await expect(history).toBeVisible();const scaleRows=history.locator('.history-events').getByRole('button',{name:/SIMULATED History owner changed a source scale/});await expect(scaleRows).toHaveCount(2);await expect(history.getByText(/added a UCSC track/)).toHaveCount(0);
  const revision=page.getByRole('slider',{name:'History revision',exact:true});await revision.fill('0');await expect(page.getByRole('region',{name:'Historical playback',exact:true})).toBeVisible();await expect(revision).toHaveValue('0');
  await testInfo.attach('history-replay-viewport',{body:await page.screenshot({path:testInfo.outputPath('history-replay-viewport.png')}),contentType:'image/png'});
  const beforeArrival=structuredClone(work);await command('Pan left');const dialog=page.getByRole('dialog',{name:'Scene controls',exact:true}),reason=dialog.locator('[data-settings-availability-group]');await expect(reason).toHaveCount(1);await expect(reason).toBeVisible();await expect(reason).toBeFocused();await expect(reason).toHaveText('Pan and zoom unavailable during replay.');
  const ids=[];for(const name of ['Pan left','Pan right','Zoom out','Zoom in']){const control=dialog.getByRole('button',{name,exact:true});await expect(control).toBeDisabled();ids.push(await control.getAttribute('aria-describedby'));}expect(ids.every(Boolean)).toBe(true);expect(new Set(ids).size).toBe(4);
  await page.keyboard.press('Shift+Tab');await expect(dialog.getByRole('button',{name:'Reset to head-on view',exact:true})).toBeFocused();await page.keyboard.press('Tab');await expect(reason).toBeFocused();expect(work).toEqual(beforeArrival);expect(writes).toHaveLength(3);
  await expectReadableRotation(page,dialog);await testInfo.attach('history-disabled-navigation-reason',{body:await page.screenshot({path:testInfo.outputPath('history-disabled-navigation-reason.png')}),contentType:'image/png'});
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(revision).toHaveValue('0');
  expect(work.initial).toEqual(original.initial);expect(work.state.sequence).toBe(original.state.sequence);expect(work.state.reference).toBe(original.state.reference);expect(work.state.selection).toEqual(original.state.selection);expect(work.state.tracks[0]).toEqual({...track,scaleLock:null});expect(work.events.map(event=>event.type)).toEqual(['track','track','view']);expect(writes.every(write=>write.path===`/api/workspaces/${work.id}/events`&&write.method==='POST')).toBe(true);expect(errors).toEqual([]);expect(unknown).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-history-toolbar-diagnostics',{body:JSON.stringify({reads,writes,errors,unknown,overflow}),contentType:'application/json'});}
});
