import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';

// Controlled catalog/schema HTTP fixtures. No live provider or false reference
// DNA: working DNA is SIMULATED custom; a supported wide browse selects hg38.
// Backend source-ID resolution is a separate server-test boundary.
for(const layout of ['studio','immersive'])test(`${layout}: viewer and replay inspect current catalog while only live editable Add mutates one source`,async({page},testInfo)=>{
 const user={id:'SIMULATED-catalog-user-'+layout,name:'SIMULATED catalog user',guest:false};
 let initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-catalog-working',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 for(const key of Object.keys(initial.overlays))initial=applyAction(initial,{type:'overlay',payload:{key,enabled:false}});
 initial=applyAction(initial,{id:'browse',type:'browse',payload:{genome:'hg38',chrom:'chr1',start:0,end:1000000,view:{center:500000,span:1000000,sceneLevel:'chromosome',camera:null}}});
 const makeWork=(id,viewer)=>{const event={id:id+'-view',type:'view',payload:{panX:1},userId:user.id,revision:1,time:1700000000000};return {id,name:'SIMULATED '+(viewer?'viewer':'editable')+' catalog',owner:viewer?'SIMULATED-other-owner':user.id,members:[user.id],roles:{[user.id]:viewer?'viewer':'owner'},initial:structuredClone(initial),state:applyAction(initial,event),revision:1,events:[event]};};
 const viewer=makeWork('SIMULATED-viewer-'+layout,true),editable=makeWork('SIMULATED-editable-'+layout,false),viewerBefore=structuredClone(viewer),editableBefore=structuredClone(editable);
 const definition={id:'SIMULATED-catalog-row',catalogId:'SIMULATED-catalog-row',sourceTrack:'SIMULATED-catalog-row',assembly:'hg38',source:'UCSC',label:'SIMULATED inspectable source',description:'Controlled SIMULATED catalog metadata; not a biological measurement claim',type:'bed',kind:'custom',compatibility:{state:'available',renderer:'interval'}};
 const reads=[],writes=[],errors=[],unknown=[];let overflow=false,schemaReads=0,catalogReads=0,committed=null,historySelection=null;
 const keep=(rows,value)=>{if(rows.length>=96)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:viewer.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 page.on('request',request=>{if(request.method()!=='POST')return;const body=request.postData()||'';if(Buffer.byteLength(body)>8192)overflow=true;keep(writes,{path:new URL(request.url()).pathname,body:body.slice(0,8192)});});
 await page.route('**/api/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(request.method()!=='GET'){
   let event;try{event=request.postDataJSON();}catch{}
   if(path===`/api/workspaces/${editable.id}/events`&&request.method()==='POST'&&writes.length===1&&event?.type==='view'&&event.revision===1&&JSON.stringify(event.payload)===JSON.stringify({panel:'history'})&&typeof event.id==='string'){
    historySelection={...event,revision:2,userId:user.id,time:1700000000500};editable.state=applyAction(editable.state,historySelection);editable.events.push(historySelection);editable.revision=2;
    return route.fulfill({json:{workspace:editable,event:historySelection}});
   }
   if(path===`/api/workspaces/${editable.id}/events`&&request.method()==='POST'&&writes.length===2&&event?.type==='track'&&event.revision===2&&event.payload?.catalogSelection===true&&event.payload.id===definition.id&&event.payload.catalogId===definition.id&&event.payload.assembly==='hg38'&&event.payload.kind==='custom'&&typeof event.id==='string'){
    committed={...event,revision:3,userId:user.id,time:1700000001000,payload:{...definition,id:'source-SIMULATED-catalog',features:[]}};
    editable.state=applyAction(editable.state,committed);editable.events.push(committed);editable.revision=3;
    return route.fulfill({json:{workspace:editable,event:committed}});
   }
   return route.fulfill({status:400,json:{error:'Only the exact explicit live editable catalog Add is admitted'}});
  }
  keep(reads,path);let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[viewer,editable];
  else if(path===`/api/workspaces/${viewer.id}`)value=viewer;else if(path===`/api/workspaces/${editable.id}`)value=editable;
  else if(path==='/api/organisms')value=[{id:'hg38',name:'Human reference catalog fixture',assembly:'hg38'}];
  else if(path==='/api/genome/hg38/chromosomes')value=[{name:'chr1',size:1000000}];
  else if(path==='/api/genome/hg38/chromosome-overview'){expect(url.searchParams.get('chrom')).toBe('chr1');value={genome:'hg38',chrom:'chr1',size:1000000,genes:[],bins:[],representativeLabels:[],warnings:['SIMULATED controlled annotation fixture; no biological absence claim']};}
  // Replay inspects historical working DNA (custom), not the live hg38 browse.
  // Both catalogs are explicit SIMULATED metadata; no provider-ID resolution claim.
  else if(path==='/api/genome/hg38/tracks'||path==='/api/genome/custom/tracks'){catalogReads++;value=[{...definition,assembly:path.includes('/custom/')?'custom':'hg38'}];}
  else if(path==='/api/genome/hg38/schema'||path==='/api/genome/custom/schema'){expect(url.searchParams.get('id')).toBe(definition.id);schemaReads++;value={fields:[{name:'SIMULATED-original-field',type:'string'}],source:'SIMULATED schema fixture'};}
  else if(path==='/api/track'){expect(url.searchParams.get('id')).toBe(definition.id);value={...definition,features:[],status:'empty',completeness:{complete:true}};}
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else if(path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared catalog fixture read; no reference DNA substitute'}});}
  await fulfillEvidenceFixture(route,value);
 });
 const command=async label=>{await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();};
 const openCatalog=async(assembly='hg38')=>{await command('Evidence source catalog');const dialog=page.getByRole('dialog',{name:'UCSC track catalog',exact:true});await expect(dialog).toBeVisible();await expect(dialog.getByText('Assembly: '+assembly+'.',{exact:false})).toBeVisible();await expect(dialog.getByRole('button',{name:'Inspect schema: '+definition.label,exact:true})).toBeVisible();return dialog;};
 const inspect=async dialog=>{const before=schemaReads;await dialog.getByRole('button',{name:'Inspect schema: '+definition.label,exact:true}).click();await expect(dialog.locator('pre')).toContainText('SIMULATED-original-field');expect(schemaReads).toBe(before+1);};
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  let dialog=await openCatalog();await inspect(dialog);await expect(dialog.getByRole('button',{name:'Add '+definition.label,exact:true})).toBeDisabled();await expect(dialog.getByText(/requires edit permission/)).toBeVisible();expect(writes).toEqual([]);
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await command('Open workspace controls');await page.getByRole('combobox',{name:'Select workspace',exact:true}).selectOption(editable.id);
  await command('History & replay');await expect.poll(()=>editable.revision).toBe(2);expect(writes).toHaveLength(1);expect(JSON.parse(writes[0].body)).toMatchObject({type:'view',payload:{panel:'history'}});
  await page.getByRole('slider',{name:'History revision',exact:true}).fill('0');await expect(page.getByRole('region',{name:'Historical playback',exact:true})).toBeVisible();
  dialog=await openCatalog('custom');await inspect(dialog);await expect(dialog.getByRole('button',{name:'Add '+definition.label,exact:true})).toBeDisabled();await expect(dialog.getByText(/Return to live to add evidence sources/)).toBeVisible();expect(writes).toHaveLength(1);
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await page.getByRole('region',{name:'Historical playback',exact:true}).getByRole('button',{name:'Return to live',exact:true}).click();
  dialog=await openCatalog();const add=dialog.getByRole('button',{name:'Add '+definition.label,exact:true});await expect(add).toBeEnabled();expect(writes).toHaveLength(1);await add.click();await expect.poll(()=>editable.revision).toBe(3);
  expect(writes).toHaveLength(2);const sent=JSON.parse(writes[1].body);expect(sent).toMatchObject({revision:2,type:'track',payload:{catalogSelection:true,id:definition.id,catalogId:definition.id,assembly:'hg38',kind:'custom'}});
  expect(editable.state).toEqual(applyAction(applyAction(editableBefore.state,historySelection),committed));expect(editable.state.sequence).toBe(editableBefore.state.sequence);expect(editable.state.genome).toBe('custom');expect(editable.state.source).toBe('SIMULATED');expect(editable.state.browseLocation).toEqual(initial.browseLocation);expect(viewer).toEqual(viewerBefore);
  // Three dialog loads plus existing reference metadata loads for viewer,
  // editable, and return-to-live contexts; schema inspection itself adds none.
  expect(schemaReads).toBe(2);expect(catalogReads).toBe(6);expect(errors).toEqual([]);expect(unknown).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-catalog-availability-diagnostics',{body:JSON.stringify({reads,writes,errors,unknown,overflow,schemaReads,catalogReads}),contentType:'application/json'});}
});
