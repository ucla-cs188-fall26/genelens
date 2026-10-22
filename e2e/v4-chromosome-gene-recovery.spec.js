import {test,expect} from '@playwright/test';
import {referenceTile} from '../shared/sequence-navigation.js';

// Actual App/detail renderer + conventional context; synthetic GET receipts only.
// No genomic picks, scientific computation or provider completeness claim.
const size=10000000,advisory='SIMULATED annotation receipt: coverage is partial, not proof of absent genes';
const receipt=nonempty=>({genome:'hg38',chrom:'chr1',size,track:{id:'SIMULATED-genes',label:'SIMULATED declared gene source'},genes:nonempty?[{id:'SIMULATED-observed',name:'SIMULATED_observed',start:3000000,end:7000000,strand:'+'}]:[],bins:[],truncated:true,warnings:[advisory]});
for(const layout of ['studio','immersive'])test(`${layout}: chromosome gene reads recover through conventional and scene retries without changing source or camera`,async({page},testInfo)=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();const created=await page.request.post('/api/workspaces',{data:{name:`SIMULATED chromosome detail retry ${layout}`}});expect(created.ok()).toBeTruthy();let work=await created.json();
 const browseLocation={genome:'hg38',chrom:'chr1',start:1000,end:1120};
 for(const [type,payload]of [['load',{genome:'custom',chrom:'SIMULATED-working',start:0,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[]}],['browse',{...browseLocation,view:{center:1060,span:120,sceneLevel:'sequence',dockOpen:false,camera:null}}]]){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBeTruthy();return response.json();};
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
 const calls=[],regionReads=[],haloReads=[],posts=[],postBodies=[],viewEvents=[],errors=[];let overflow=false,releaseEmpty,releaseNonempty;
 const emptyGate=new Promise(resolve=>releaseEmpty=resolve),nonemptyGate=new Promise(resolve=>releaseNonempty=resolve);
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'){if(posts.length<16){posts.push(new URL(request.url()).pathname);const raw=request.postData()||'';let body=null;if(raw.length>65536)overflow=true;else try{body=JSON.parse(raw);}catch{overflow=true;}postBodies.push(body);}else overflow=true;}});
 await page.route('**/api/organisms',route=>route.fulfill({json:[{id:'hg38',name:'Human'}]}));
 await page.route('**/api/genome/hg38/chromosomes',route=>route.fulfill({json:[{name:'chr1',size}]}));
 // Reference browsing performs separate read-only viewport reads. Every such
 // boundary is retained and explicitly SIMULATED, never installed as working DNA.
 const tiles=[referenceTile(1060,120,size),referenceTile(size/2,500,size)];
 // AutomaticAnalysis's existing default reference-motif path reads at most99
 // flanking bases on either side of each loaded tile. These are NOT viewport
 // tile reads and never ask for tracks. Derive exact bounds from the same two
 // source tiles; no arbitrary coordinate/provider request is accepted.
 const halos=tiles.flatMap(tile=>{const width=Math.min(99,Math.floor((100000-(tile.end-tile.start))/2));return [{start:Math.max(0,tile.start-width),end:tile.start},{start:tile.end,end:tile.end+width}];});
 await page.route('**/api/region?*',route=>{
  expect(route.request().method()).toBe('GET');const url=new URL(route.request().url()),query=Object.fromEntries(url.searchParams);expect(query.genome).toBe('hg38');expect(query.chrom).toBe('chr1');expect(['true','false']).toContain(query.tracks);const start=Number(query.start),end=Number(query.end),isTile=tiles.some(tile=>tile.start===start&&tile.end===end);
  if(isTile){if(regionReads.length>=8){overflow=true;return route.fulfill({status:500,json:{error:'Unexpected viewport read count'}});}regionReads.push({genome:query.genome,chrom:query.chrom,start,end,tracks:query.tracks});}
  else{expect(halos).toContainEqual({start,end});expect(query.tracks).toBe('false');if(haloReads.length>=8){overflow=true;return route.fulfill({status:500,json:{error:'Unexpected motif halo read count'}});}haloReads.push({genome:query.genome,chrom:query.chrom,start,end,tracks:query.tracks});}
  return route.fulfill({json:{genome:'hg38',chrom:'chr1',start,end,sequence:'A'.repeat(end-start),source:'SIMULATED reference viewport GET fixture',tracks:[],warnings:['SIMULATED reference excerpt; not biological reference verification']}});
 });
 await page.route('**/api/genome/hg38/chromosome-overview?*',async route=>{
  expect(route.request().method()).toBe('GET');const url=new URL(route.request().url());expect(url.searchParams.get('chrom')).toBe('chr1');
  if(calls.length>=5){overflow=true;return route.fulfill({status:500,json:{error:'Unexpected read count'}});}calls.push({genome:'hg38',chrom:'chr1',attempt:calls.length+1});
  if([1,2,4].includes(calls.length))return route.fulfill({status:503,json:{error:'SIMULATED temporary overview outage'}});
  if(calls.length===3){await emptyGate;return route.fulfill({json:receipt(false)});}
  await nonemptyGate;return route.fulfill({json:receipt(true)});
 });
 const canvas=page.locator('.scene canvas'),context=page.locator('.genome-context'),contextRetry=context.getByRole('button',{name:'Retry chromosome genes',exact:true}),sceneRetry=page.locator('.scene button:not(.genome-context button)').filter({hasText:/^Retry chromosome genes$/});
 const pose=()=>canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const snapshot=detail.snapshot;if(!snapshot)throw Error('Actual camera snapshot unavailable');return {position:snapshot.position,quaternion:snapshot.quaternion,target:snapshot.target,projection:snapshot.projectionMatrix};});
 const openContext=async()=>{await expect(context).toBeVisible();if(await context.getAttribute('open')===null)await context.locator('summary').click();};
 const evidence={layout,scope:'Canonical custom SIMULATED working construct plus supported hg38 browse context; SIMULATED GET metadata/reference excerpts, not biological reference verification',browseLocation,calls,regionReads,haloReads,allowedHalos:halos,posts,postBodies,viewEvents,errors,poses:[]};
 try{
  await page.goto('/');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  const chromosome=page.getByRole('button',{name:'Chromosome',exact:true});await expect(chromosome).toBeEnabled();await expect.poll(()=>regionReads.filter(read=>read.start===tiles[0].start&&read.end===tiles[0].end).length).toBe(2);expect(regionReads.slice(0,2).map(read=>read.tracks)).toEqual(['false','true']);for(const halo of halos.slice(0,2))await expect.poll(()=>haloReads.some(read=>read.start===halo.start&&read.end===halo.end&&read.tracks==='false')).toBe(true);expect(calls).toHaveLength(0);await chromosome.click();await openContext();
  await expect(context).toContainText('Chromosome gene map read failed');await expect(context).not.toContainText('Loading chromosome');await expect(contextRetry).toBeVisible();await expect(sceneRetry).toBeVisible();expect(calls).toHaveLength(1);
  await expect.poll(async()=>(await read()).state.view.sceneLevel).toBe('chromosome');const before=await read(),initialPose=await pose();evidence.poses.push(initialPose);expect(posts).toEqual([`/api/workspaces/${work.id}/events`]);
  await contextRetry.focus();await contextRetry.press('Enter');await expect.poll(()=>calls.length).toBe(2);await expect(contextRetry).toBeVisible();await expect(context).toContainText('Chromosome gene map read failed');expect(await pose()).toEqual(initialPose);
  await sceneRetry.focus();await sceneRetry.press('Enter');await expect.poll(()=>calls.length).toBe(3);await expect(context).toContainText('Loading chromosome gene map');await expect(sceneRetry).toHaveCount(0);await expect(contextRetry).toHaveCount(0);expect(await pose()).toEqual(initialPose);releaseEmpty();
  await expect(page.locator('.scene')).toContainText('0 returned gene regions');await expect(page.locator('.scene')).toContainText('does not imply absent genes');await expect(context).toContainText(advisory);await expect(sceneRetry).toHaveCount(0);await expect(contextRetry).toHaveCount(0);expect(calls).toHaveLength(3);expect(await pose()).toEqual(initialPose);
  // Explicit native scale choices create a second eligible read lifecycle.
  // These view-only commands are counted, not hidden as metadata retries.
  await page.getByRole('button',{name:'Helix',exact:true}).click();await expect.poll(async()=>(await read()).state.view.sceneLevel).toBe('sequence');await chromosome.click();await expect(context).toContainText('Chromosome gene map read failed');expect(calls).toHaveLength(4);
  const reloadedPose=await pose();evidence.poses.push(reloadedPose);await contextRetry.focus();await contextRetry.press('Space');await expect.poll(()=>calls.length).toBe(5);await expect(context).toContainText('Loading chromosome gene map');releaseNonempty();
  await expect(page.locator('.scene')).toContainText('Colored regions: annotated gene spans');await expect(page.locator('.scene')).toContainText('SIMULATED_observed');await expect(context).toContainText('SIMULATED declared gene source');await expect(context).toContainText(advisory);await expect(sceneRetry).toHaveCount(0);await expect(contextRetry).toHaveCount(0);expect(await pose()).toEqual(reloadedPose);
  await expect.poll(async()=>(await read()).events.length).toBe(before.events.length+2);const after=await read();expect(after.state).toEqual(before.state);expect(after.events.slice(0,before.events.length)).toEqual(before.events);const added=after.events.slice(before.events.length);viewEvents.push(...added);expect(added.map(event=>event.type)).toEqual(['view','view']);
  // updateView sends its complete merged view, not the sparse footer intent.
  // Keep every field and validate the separately timestamped two-point gesture.
  const expectedViews=[{...before.state.view,span:500,geneView:false,sceneLevel:'sequence',camera:null},{...before.state.view,span:size,geneView:false,center:size/2,sceneLevel:'chromosome',camera:null}];
  for(let index=0;index<2;index++){
   const event=added[index],expected=expectedViews[index],samples=event.payload.samples,previous=index===0?before.state.view:expectedViews[index-1];
   expect(samples).toHaveLength(2);for(const sample of samples){expect(Number.isFinite(sample.time)).toBe(true);expect(sample.time).toBeGreaterThanOrEqual(0);}expect(samples[1].time).toBeGreaterThanOrEqual(samples[0].time);
   expect(samples[0]).toEqual({time:samples[0].time,center:previous.center,span:previous.span,rotation:previous.rotation});expect(samples[1]).toEqual({time:samples[1].time,center:expected.center,span:expected.span,rotation:expected.rotation});
   expect(event.payload).toEqual({...expected,samples});expect(event.userId).toBe(user.id);expect(event.revision).toBe(before.revision+index+1);
  }
  expect(postBodies).toHaveLength(3);const postedEvents=[before.events.at(-1),...added];for(let index=0;index<3;index++){const event=postedEvents[index];expect(event.type).toBe('view');expect(postBodies[index]).toEqual({id:event.id,type:'view',revision:event.revision-1,payload:event.payload,compact:true});}
  expect(after.state.sequence).toBe('ACGT'.repeat(30));expect(after.state.genome).toBe('custom');expect(after.state.chrom).toBe('SIMULATED-working');expect(after.state.source).toBe('SIMULATED');expect(after.state.browseLocation).toEqual(browseLocation);expect(after.state.view.sceneLevel).toBe('chromosome');expect(calls).toHaveLength(5);expect(posts).toEqual(Array(3).fill(`/api/workspaces/${work.id}/events`));expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{releaseEmpty();releaseNonempty();await testInfo.attach('chromosome-detail-gene-recovery',{body:JSON.stringify({...evidence,overflow},null,2),contentType:'application/json'});}
});
