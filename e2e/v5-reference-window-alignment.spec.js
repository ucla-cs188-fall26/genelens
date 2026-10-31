import {test,expect} from '@playwright/test';
import {applyAction} from '../shared/model.js';
import {browsingState} from '../shared/browsing.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {withSceneControl} from './helpers/scene-controls.js';
import {inspectSequencePoint,sequenceScreenPoint} from './helpers/visible-sequence-contact.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';

const declaredBase=coordinate=>'ACGT'[((coordinate%4)+4)%4];
const declaredSequence=(start,end)=>Array.from({length:end-start},(_,i)=>declaredBase(start+i)).join('');
const complement={A:'T',C:'G',G:'C',T:'A'};
// Real original auth/import/mutation/publication. Only external UCSC transport
// is controlled; this proves the application's source/lifetime path, not real
// biological retrieval or a synthetic analysis result's scientific validity.
for(const layout of ['studio','immersive'])test(`${layout}: nonuniform reference detailed physical edges match the read-only Dock`,async({page},testInfo)=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBe(true);const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:'Owned reference consumer '+layout}});expect(created.ok()).toBe(true);let work=await created.json();
 const original='A'.repeat(120),load={id:crypto.randomUUID(),revision:++work.revision,userId:user.id,time:Date.now(),type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:original,source:'UCSC',tracks:[]}};
 work.state=applyAction(work.state,load);work.events.push(load);
 const archive=await createProjectArchive(work);validateProjectBundle(archive);expect(await verifyProjectArchive(archive)).toBe(true);
 const imported=await page.request.post('/api/workspaces/import',{data:archive});expect(imported.ok(),await imported.text()).toBe(true);work=await imported.json();
 const viewed=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'view',payload:{center:1060,span:120,sceneLevel:'sequence',dockOpen:true,geneView:false,camera:null,reducedMotion:true}}});expect(viewed.ok(),await viewed.text()).toBe(true);
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBe(true);return response.json();};
 const baseline=await read(),requests=[],errors=[],unintended=[],nativeReads=[];
 page.on('pageerror',error=>{errors.push(error.message);console.error('Alignment browser pageerror:',error.message);});page.on('request',request=>{if(request.method()==='POST'&&/\/api\/.*(?:optimize|research|train|generate|alphafold|similarity)/.test(new URL(request.url()).pathname))unintended.push(request.url());});
 page.on('response',response=>{if(new URL(response.url()).pathname===`/api/workspaces/${work.id}`&&response.request().method()==='GET')nativeReads.push(response.headers()[WORKSPACE_SHAPE_HEADER.toLowerCase()]);});
 await page.route('**/api/organisms',route=>route.fulfill({json:[{id:'hg38',name:'SIMULATED external reference'}]}));
 await page.route('**/api/genome/hg38/**',route=>{
  const url=new URL(route.request().url());let json;
  if(url.pathname.endsWith('/chromosomes'))json=[{name:'chr1',size:1000000},{name:'chr2',size:1000000}];
  else if(url.pathname.endsWith('/search'))json=[{name:'SIMULATED reference locus B',chrom:'chr2',start:8192,end:8704}];
  else if(url.pathname.endsWith('/chromosome-overview'))json={genome:'hg38',chrom:url.searchParams.get('chrom'),size:1000000,genes:[],bins:[]};
  else if(url.pathname.endsWith('/tracks'))json=[];
  else return route.fulfill({status:400,json:{error:'Unexpected controlled external endpoint'}});
  return route.fulfill({json});
 });
 await page.route('**/api/region?*',route=>{const url=new URL(route.request().url()),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end')),chrom=url.searchParams.get('chrom');requests.push({chrom,start,end,tracks:url.searchParams.get('tracks')});return route.fulfill({json:{genome:'hg38',chrom,start,end,sequence:declaredSequence(start,end),source:'UCSC',sourceVersion:'controlled-reference-v1',tracks:[],warnings:[],fetchedAt:'2026-10-31T00:00:00Z'}});});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{actor:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();
 const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(editor).toHaveValue(original);await expectWorkspaceSaved(page,layout);
 await page.getByRole('combobox',{name:'Search genome',exact:true}).fill('owned-reference-locus');await page.getByRole('option').filter({hasText:'SIMULATED reference locus B'}).click();
 await expect.poll(async()=>(await read()).state.browseLocation?.chrom).toBe('chr2');await expect(page.locator('.scene')).toHaveAttribute('data-reference-source','owned');
 const preview=page.getByRole('textbox',{name:'Visible reference DNA',exact:true});await expect(preview).toHaveAttribute('readonly','');await expect.poll(async()=>(await preview.inputValue()).length).toBe(200);const initialLabel=await page.locator('label[for=visible-reference-dna]').textContent(),initialRange=initialLabel.match(/chr2:([\d,]+)\u2013([\d,]+)/);expect(initialRange).toBeTruthy();expect(await preview.inputValue()).toBe(declaredSequence(Number(initialRange[1].replaceAll(',',''))-1,Number(initialRange[2].replaceAll(',',''))));await expect(editor).toHaveValue(original);await expect(editor).not.toBeEditable();
 await withSceneControl(page,'Bases');await expect.poll(async()=>(await read()).state.view.span).toBe(72);
 const sequenceSamples=()=>canvas.evaluate(node=>{const detail={point:[0,0,0],inspectSequenceSamples:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot?.sequenceSamples;});
 await expect.poll(async()=>(await sequenceSamples())?.samples?.length??0).toBeGreaterThan(0);
 let contact;
 for(const sample of (await sequenceSamples()).samples){const snapshot=await inspectSequencePoint(canvas,sample.point),hit=snapshot?.geometry?.hits?.find(hit=>hit.genomicTarget);if(hit?.genomicTarget==='sequence'&&hit.instanceId===sample.instanceId){contact={sample,point:await sequenceScreenPoint(canvas,snapshot)};break;}}
 expect(contact,'Actual current half-bond must be reachable through the original raycaster').toBeTruthy();await page.mouse.click(contact.point.x,contact.point.y);await expect(page.getByText(declaredBase(Math.floor(contact.sample.coordinate))+' \u00b7 '+complement[declaredBase(Math.floor(contact.sample.coordinate))],{exact:true}).first()).toBeVisible();
 const currentContact=await inspectSequencePoint(canvas,contact.sample.point),ctrlPoint=await sequenceScreenPoint(canvas,currentContact);expect(currentContact.geometry.hits.find(hit=>hit.genomicTarget)?.genomicTarget).toBe('sequence');
 await page.keyboard.down('Control');await page.mouse.click(ctrlPoint.x,ctrlPoint.y);await page.keyboard.up('Control');await expect.poll(async()=>(await read()).state.view.span).toBe(36);
 await expectWorkspaceSaved(page,layout);expect(await canvas.evaluate((node,old)=>node===old,originalCanvas)).toBe(true);
 const final=await read();for(const key of ['genome','chrom','start','sequence','reference','sequenceRevision','source','tracks','annotations'])expect(final.state[key],key).toEqual(baseline.state[key]);expect(final.events.filter(event=>['load','edit','annotation','analysis'].includes(event.type))).toEqual(baseline.events.filter(event=>['load','edit','annotation','analysis'].includes(event.type)));
 expect(browsingState(final.state).chrom).toBe('chr2');expect(requests.length).toBeGreaterThan(0);expect(requests.every(query=>query.end>query.start&&query.end-query.start<=100000&&query.tracks==='false')).toBe(true);await testInfo.attach('owned-reference-main-consumers',{body:JSON.stringify({layout,source:await page.locator('.scene').getAttribute('data-reference-source'),workingSequencePreserved:final.state.sequence===original,browsedChrom:browsingState(final.state).chrom,span:final.state.view.span,referenceRequests:requests,nativeShapeHeaders:nativeReads,sequenceSamples:(await sequenceSamples()),sameCanvas:await canvas.evaluate((node,old)=>node===old,originalCanvas),scientificPosts:unintended,errors,qualification:'Real original HTTP/workspace/publication and original current sequence raycaster; external UCSC transport is SIMULATED absolute-coordinate ACGT payload. No live biological retrieval, general timing, all-input or allocation certificate.'}),contentType:'application/json'});await testInfo.attach('owned-reference-main-canvas-dock',{body:await page.screenshot({path:testInfo.outputPath('owned-reference-main-canvas-dock.png')}),contentType:'image/png'});expect(nativeReads.some(Boolean),'Real workspace HTTP publication must carry original source shape headers').toBe(true);expect(unintended).toEqual([]);expect(errors).toEqual([]);

 // Last additive alignment gate: derive edges from actual current renderer samples,
 // then independently prove each physical edge with the original native raycaster.
 const beforeEdges=await read();let sampled;
 await expect.poll(async()=>{sampled=await sequenceSamples();return sampled?.totalInstances;}).toBe(72);
 const samples=sampled.samples.filter(s=>s.isCurrent).sort((a,b)=>a.instanceId-b.instanceId);
 expect(samples.length).toBeGreaterThan(1);const first=samples[0],second=samples.find(s=>s.instanceId!==first.instanceId);expect(second).toBeTruthy();
 expect(second.uuid).toBe(first.uuid);expect(second.coordinate-first.coordinate).toBe((second.instanceId-first.instanceId)/2);
 for(const s of samples){expect(s.coordinate%1).toBe(.5);expect(Math.abs(s.point[1]-first.point[1])).toBeLessThan(.0001);expect(Math.abs(s.point[2]-first.point[2])).toBeLessThan(.0001);}
 const edges=[];
 for(const instanceId of [0,sampled.totalInstances-2]){
  const coordinate=first.coordinate+(instanceId-first.instanceId)/2,ratio=(coordinate-first.coordinate)/(second.coordinate-first.coordinate),point=first.point.map((n,i)=>n+(second.point[i]-n)*ratio);
  const snapshot=await inspectSequencePoint(canvas,point),hit=snapshot?.geometry?.hits?.find(h=>h.genomicTarget);
  expect(hit?.genomicTarget).toBe('sequence');expect(hit?.instanceId).toBe(instanceId);
  const screen=await sequenceScreenPoint(canvas,snapshot);await page.mouse.move(screen.x,screen.y);
  const pair=declaredBase(Math.floor(coordinate))+' \u00b7 '+complement[declaredBase(Math.floor(coordinate))];
  await expect(page.getByText(pair,{exact:true}).first()).toBeVisible();
  const tooltip=page.getByRole('tooltip');await expect(tooltip).toContainText('Watson\u2013Crick pairing \u00b7 chr2:'+(Math.floor(coordinate)+1));
  edges.push({instanceId,coordinate,point,hit:{instanceId:hit.instanceId,genomicTarget:hit.genomicTarget},pair,tooltip:await tooltip.textContent()});
 }
 const label=await page.locator('label[for=visible-reference-dna]').textContent(),range=label.match(/chr2:([\d,]+)\u2013([\d,]+)/);expect(range).toBeTruthy();
 const dockStart=Number(range[1].replaceAll(',',''))-1,dockEnd=Number(range[2].replaceAll(',','')),text=await preview.inputValue(),physicalStart=Math.floor(edges[0].coordinate),physicalEnd=Math.floor(edges[1].coordinate)+1;
 await testInfo.attach('actual-reference-window-alignment',{body:JSON.stringify({layout,view:beforeEdges.state.view,edges,dock:{label,start:dockStart,end:dockEnd,text},physical:{start:physicalStart,end:physicalEnd,text:declaredSequence(physicalStart,physicalEnd)},scope:'Declared SIMULATED absolute-coordinate ACGT. Edges extrapolated only from actual straight detailed renderer samples and independently verified by original raycaster instance IDs; no duplicate window compiler or biological claim.'}),contentType:'application/json'});
 await testInfo.attach('actual-reference-window-alignment',{body:await page.screenshot({path:testInfo.outputPath('actual-reference-window-alignment.png')}),contentType:'image/png'});
 const afterEdges=await read();expect(afterEdges.state).toEqual(beforeEdges.state);expect(afterEdges.events).toEqual(beforeEdges.events);expect(afterEdges.revision).toBe(beforeEdges.revision);expect(await canvas.evaluate((n,old)=>n===old&&n.isConnected,originalCanvas)).toBe(true);expect(unintended).toEqual([]);expect(errors).toEqual([]);
 expect(text).toBe(declaredSequence(dockStart,dockEnd));expect(dockStart).toBe(physicalStart);expect(dockEnd).toBe(physicalEnd);expect(text).toBe(declaredSequence(physicalStart,physicalEnd));
});
