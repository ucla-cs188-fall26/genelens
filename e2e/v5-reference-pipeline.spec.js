import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';
import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {findVisibleSequenceContact,inspectSequencePoint} from './helpers/visible-sequence-contact.js';
import {referencePipelinePostKind} from './helpers/reference-pipeline-post-policy.js';

// Native App/canvas/keyboard, controlled API responses. Not live UCSC, HTTP
// broker fairness, GPU latency, biological validation or numerical acceptance.
for(const layout of ['studio','immersive'])test(`${layout}: verified reference pipeline keeps DNA independent, reuses loci and retires cancelled account demand`,async({page},testInfo)=>{
 const user={id:'reference-native-'+layout,name:'SIMULATED reference pipeline',guest:false,color:'#66dfb1'},working='ACGT'.repeat(24),initial=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED-working-construct',start:5000,sequence:working,source:'SIMULATED',tracks:[]}});
 const view={...initial.view,center:1018,span:72,sceneLevel:'sequence',dockOpen:false,camera:null,strand:'+'},seed={id:'SIMULATED-browse-seed',type:'browse',payload:{genome:'hg38',chrom:'chr1',start:982,end:1054,view},revision:1,time:1,userId:user.id};
 const work={id:'reference-native-work-'+layout,name:'SIMULATED independent reference/working source',owner:user.id,members:[user.id],roles:{[user.id]:'owner'},initial,state:applyAction(initial,seed),revision:1,events:[seed]},baseline=structuredClone(work.state),calls=[],posts=[],failed=[],errors=[],routeFailures=[],authReads=[];let overflow=false,loggedOut=false,phase='signed-in',guestCreated=false,guestOpened=false,releaseGenes,releaseThird;
 // A separate, already saved guest document avoids implicit document creation
 // and demonstration-load writes after the canonical logout→guest transition.
 const guest={id:'reference-native-guest-'+layout,name:'SIMULATED verified new guest '+layout,guest:true,color:'#c9a7ff'},guestState=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED-guest-construct',start:0,sequence:'TGCA'.repeat(4),source:'SIMULATED',tracks:[]}}),guestWork={id:'reference-native-guest-work-'+layout,name:'SIMULATED distinct guest workspace',owner:guest.id,members:[guest.id],roles:{[guest.id]:'owner'},initial:guestState,state:guestState,revision:0,events:[]},guestBaseline=structuredClone(guestWork);
 const genesGate=new Promise(resolve=>releaseGenes=resolve),thirdGate=new Promise(resolve=>releaseThird=resolve);
 const bounded=(array,value,limit=64)=>{if(array.length>=limit)overflow=true;else array.push(value);};
 page.on('pageerror',error=>bounded(errors,error.message.slice(0,2000)));
 page.on('requestfailed',request=>{const url=new URL(request.url());if(url.pathname==='/api/region')bounded(failed,{chrom:url.searchParams.get('chrom'),error:request.failure()?.errorText??null});});
 await page.addInitScript(({id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+id,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false}));},{id:user.id,layout});
 await page.route('**/api/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();let data;
  if(method==='POST'){
   const raw=request.postData()||'';if(Buffer.byteLength(raw)>65536){overflow=true;return route.fulfill({status:413,json:{error:'Fixture POST bound exceeded'}});}const body=request.postDataJSON();bounded(posts,{path,body});
   const kind=referencePipelinePostKind(path,body,{phase,workspaceId:work.id});
   if(kind==='logout'){loggedOut=true;phase='signed-out';return route.fulfill({json:{user:null}});}
   if(kind==='guest'){guestCreated=true;phase='guest';return route.fulfill({json:{user:guest}});}
   if(kind==='event'){const event={...body,id:body.id,revision:++work.revision,time:work.revision,userId:user.id};work.events.push(event);work.state=applyAction(work.state,event);return route.fulfill({json:{workspace:work,event}});}
   bounded(routeFailures,{path,method,phase});
   return route.fulfill({status:400,json:{error:'Unexpected mutation in read-only reference fixture'}});
  }
  if(method!=='GET')return route.fulfill({status:405,json:{error:'Unexpected method'}});
  if(path==='/api/auth/me'){const current=phase==='guest'?guest:phase==='signed-out'?null:user;bounded(authReads,{phase,userId:current?.id??null,name:current?.name??null,guest:current?.guest??null});data={user:current};}
  else if(path==='/api/organisms')data=[{id:'hg38',name:'SIMULATED reference metadata'}];
  else if(path==='/api/workspaces')data=phase==='guest'?[guestWork]:phase==='signed-in'?[work]:[];
  else if(path===`/api/workspaces/${work.id}`&&phase==='signed-in')data=work;
  else if(path===`/api/workspaces/${guestWork.id}`&&phase==='guest'){guestOpened=true;data=guestWork;}
  else if(path==='/api/genome/hg38/chromosomes')data=['chr1','chr2','chr3'].map(name=>({name,size:10000}));
  else if(path==='/api/genome/hg38/tracks')data=[{id:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',assembly:'hg38',source:'UCSC',label:'SIMULATED eligible gene context',compatibility:{state:'available',renderer:'gene'}}];
  else if(path==='/api/track'){
   bounded(calls,{kind:'genes',chrom:url.searchParams.get('chrom'),start:Number(url.searchParams.get('start')),end:Number(url.searchParams.get('end'))});await genesGate;
   data={id:'ncbiRefSeqCurated',kind:'genes',source:'UCSC',assembly:'hg38',features:[],status:'empty',sourceVersion:'SIMULATED-reference-v1',versionStatus:'verified',completeness:{complete:true,returned:0},fetchedAt:'2026-10-22T00:00:00.000Z'};
  }else if(path==='/api/region'){
   const chrom=url.searchParams.get('chrom'),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));bounded(calls,{kind:'DNA',chrom,start,end,purpose:url.searchParams.get('purpose'),tracks:url.searchParams.get('tracks')});
   expect(['chr1','chr2','chr3']).toContain(chrom);expect(end-start).toBeLessThanOrEqual(100000);expect(url.searchParams.get('purpose')).toBe('visible-sequence');expect(url.searchParams.get('tracks')).toBe('false');
   if(chrom==='chr3')await thirdGate;
   data={genome:'hg38',chrom,start,end,sequence:({chr1:'C',chr2:'G',chr3:'T'}[chrom]).repeat(end-start),source:'UCSC',sourceVersion:'SIMULATED-reference-v1',fetchedAt:'2026-10-22T00:00:00.000Z',tracks:[]};
  }else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(path.endsWith('/models')||path.includes('/alphafold/'))data=[];
  else{bounded(routeFailures,{path,method});return route.fulfill({status:404,json:{error:'Undeclared fixture API'}});}
  // Aborted held requests may no longer have a live interception to fulfill.
  // Keep the actual browser requestfailed evidence, not a fabricated response.
  if(request.failure())return route.abort().catch(()=>{});
  await fulfillEvidenceFixture(route,data).catch(error=>{if(!request.failure())throw error;});
 });
 const canvas=page.locator('.scene canvas'),pose=()=>canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));if(!detail.snapshot)throw Error('Actual camera snapshot unavailable');const {position,quaternion,target,projectionMatrix,resources}=detail.snapshot;return {position,quaternion,target,projectionMatrix,resources};});
 const navigate=async chrom=>{const input=page.getByRole('combobox',{name:'Search genome',exact:true});await input.fill(`${chrom}:983-1054`);await input.press('Enter');const option=page.getByRole('listbox').getByRole('option');await expect(option).toHaveCount(1);await expect(option.locator('strong')).toHaveText(chrom);await expect(option).toContainText('Local coordinate preview');await option.click();await expect.poll(()=>work.state.browseLocation?.chrom).toBe(chrom);};
 const openCommand=async label=>{await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(palette).toBeVisible();await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();await expect(palette).toHaveCount(0);};
 let contact,readyPose,afterContextPose;
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(canvas).toHaveAttribute('data-interaction-ready','true');
  await expect.poll(()=>calls.filter(call=>call.kind==='DNA'&&call.chrom==='chr1').length).toBe(1);await expect.poll(()=>calls.filter(call=>call.kind==='genes').length).toBeGreaterThan(0);
  const referenceState={genome:'hg38',chrom:'chr1',start:982,sequence:'C'.repeat(72),view};
  await expect(async()=>{contact=await findVisibleSequenceContact(page,referenceState);await page.mouse.move(contact.point.x,contact.point.y);await expect(page.getByRole('tooltip')).toContainText('C · G');}).toPass({timeout:20000}); // Existing config's expectation bound, not a latency threshold.
  readyPose=await pose();expect(work.state.sequence).toBe(working);expect(work.state.source).toBe('SIMULATED');expect(posts).toEqual([]);
  const canvasHandle=await canvas.elementHandle(),beforeHit=contact.snapshot.geometry.hits.find(hit=>hit.genomicTarget==='sequence');expect(beforeHit).toBeTruthy();const geneResponse=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/track');releaseGenes();await (await geneResponse).finished();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
  afterContextPose=await pose();expect(afterContextPose).toEqual(readyPose);expect(await canvas.evaluate((node,same)=>node===same,canvasHandle)).toBe(true);
  const afterHit=(await inspectSequencePoint(canvas,contact.worldPoint)).geometry.hits.find(hit=>hit.genomicTarget==='sequence');expect(afterHit.uuid).toBe(beforeHit.uuid);expect(afterHit.instanceId).toBe(beforeHit.instanceId);
  await page.mouse.click(contact.point.x,contact.point.y);const card=page.getByRole('article',{name:'Anchored feature details',exact:true}),displayCoordinate=(982+contact.expectedOffset+1).toLocaleString('en-US');await expect(card).toContainText('Selected reference region');await expect(card).toContainText('Reference selection');await expect(card).toContainText(`Reference: hg38 chr1:${displayCoordinate}–${displayCoordinate}`);
  // SceneInteraction owns an ordinary reference click as a one-base selection.
  // The previously verified literal C/G hover and exact ray hit are retained;
  // field inspection is a separate explicit native action on that selection.
  await card.getByRole('button',{name:'All source fields',exact:true}).click();const inspector=page.locator('.inspector:visible');await expect(inspector.locator('.inspection h2')).toHaveText('Selected reference region');
  const field=name=>inspector.locator('dt').filter({hasText:new RegExp('^'+name+'$')}).locator('xpath=following-sibling::dd[1]');await expect(field('Assembly')).toHaveText('hg38');await expect(field('Chromosome')).toHaveText('chr1');await expect(field('Start')).toHaveText((982+contact.expectedOffset+1).toLocaleString('en-US'));await expect(field('End')).toHaveText((982+contact.expectedOffset+1).toLocaleString('en-US'));await inspector.getByRole('button',{name:'Close inspector',exact:true}).click();
  await navigate('chr2');await expect.poll(()=>calls.filter(call=>call.kind==='DNA'&&call.chrom==='chr2').length).toBe(1);await expect(async()=>{const second=await findVisibleSequenceContact(page,{...referenceState,chrom:'chr2',sequence:'G'.repeat(72)});await page.mouse.move(second.point.x,second.point.y);await expect(page.getByRole('tooltip')).toContainText('G · C');}).toPass({timeout:20000});await navigate('chr1');await expect(async()=>{const refreshed=await findVisibleSequenceContact(page,referenceState);await page.mouse.move(refreshed.point.x,refreshed.point.y);await expect(page.getByRole('tooltip')).toContainText('C · G');}).toPass({timeout:20000});expect(calls.filter(call=>call.kind==='DNA'&&call.chrom==='chr1')).toHaveLength(1);
  await navigate('chr3');await expect.poll(()=>calls.filter(call=>call.kind==='DNA'&&call.chrom==='chr3').length).toBe(1);await navigate('chr1');await expect.poll(()=>failed.filter(item=>item.chrom==='chr3').length).toBe(1);
  await navigate('chr3');await expect.poll(()=>calls.filter(call=>call.kind==='DNA'&&call.chrom==='chr3').length).toBe(2);await openCommand('Account');await page.getByRole('dialog',{name:'Your account',exact:true}).getByRole('button',{name:'Sign out',exact:true}).click();await expect.poll(()=>loggedOut).toBe(true);await expect.poll(()=>failed.filter(item=>item.chrom==='chr3').length).toBe(2);await expect.poll(()=>guestCreated).toBe(true);await expect.poll(()=>authReads.some(read=>read.phase==='guest'&&read.userId===guest.id)).toBe(true);await expect.poll(()=>guestOpened).toBe(true);await openCommand('Open workspace controls');await expect(page.locator('[data-ordinary-surface="collection"]')).toBeVisible();await expect(page.getByRole('combobox',{name:'Select workspace',exact:true})).toBeVisible();await expect(page.getByRole('combobox',{name:'Select workspace',exact:true})).toHaveValue(guestWork.id);await openCommand('Account');const guestDialog=page.getByRole('dialog',{name:'Save your research',exact:true});await expect(guestDialog).toBeVisible();await expect(guestDialog.getByRole('button',{name:'Sign out',exact:true})).toHaveCount(0);await expect.poll(()=>canvasHandle.evaluate(node=>node.isConnected)).toBe(false);
  expect(work.state.sequence).toBe(working);expect(work.state.reference).toBe(baseline.reference);expect(work.state.sequenceRevision).toEqual(baseline.sequenceRevision);expect(work.state.genome).toBe('custom');expect(work.state.chrom).toBe('SIMULATED-working-construct');expect(work.events.slice(1).every(event=>['browse','view'].includes(event.type))).toBe(true);expect(posts.filter(post=>post.path==='/api/auth/logout')).toEqual([{path:'/api/auth/logout',body:{}}]);expect(posts.filter(post=>post.path==='/api/auth/guest')).toEqual([{path:'/api/auth/guest',body:{}}]);expect(posts.every(post=>referencePipelinePostKind(post.path,post.body,{phase:post.path==='/api/auth/guest'?'signed-out':'signed-in',workspaceId:work.id})!==null)).toBe(true);expect(authReads).toEqual([{phase:'signed-in',userId:user.id,name:user.name,guest:false},{phase:'signed-out',userId:null,name:null,guest:null},{phase:'guest',userId:guest.id,name:guest.name,guest:true}]);expect(guest.id).not.toBe(user.id);expect(guestWork.id).not.toBe(work.id);expect(guestWork).toEqual(guestBaseline);expect(overflow).toBe(false);expect(routeFailures).toEqual([]);expect(errors).toEqual([]);
 }finally{releaseGenes();releaseThird();await testInfo.attach('reference-pipeline-scope',{body:JSON.stringify({layout,calls,failed,posts,authReads,phase,guestCreated,guestOpened,guestIdentity:{userId:guest.id,workspaceId:guestWork.id},errors,routeFailures,overflow,readyPose,afterContextPose,contact:contact?{expectedOffset:contact.expectedOffset,expectedInstanceId:contact.expectedInstanceId}:null,scope:'Controlled synthetic UCSC-shaped GETs; native App/pointer/keyboard/auth cancellation only. Same ray-hit object UUID is not proof of GPU resource allocation identity or latency.'}),contentType:'application/json'});}
});
