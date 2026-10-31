import {test,expect} from '@playwright/test';
import {measureViewerHelpOcclusion} from './helpers/viewer-help-occlusion.js';
import {inspectViewerHintCandidate} from './helpers/viewer-hint-candidate-diagnostic.js';
import {applyAction} from '../shared/model.js';
import {browsingState} from '../shared/browsing.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {withSceneControl} from './helpers/scene-controls.js';
import {inspectSequencePoint,sequenceScreenPoint} from './helpers/visible-sequence-contact.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';

// Real original auth/import/mutation/publication. Only external UCSC transport
// is controlled; this proves the application's source/lifetime path, not real
// biological retrieval or a synthetic analysis result's scientific validity.
for(const layout of ['studio','immersive'])test(`${layout}: owned reference receipt renders real bases and bounded Dock without replacing working DNA or Canvas`,async({page},testInfo)=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBe(true);const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:'Owned reference consumer '+layout}});expect(created.ok()).toBe(true);let work=await created.json();
 const original='A'.repeat(120),load={id:crypto.randomUUID(),revision:++work.revision,userId:user.id,time:Date.now(),type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:original,source:'UCSC',tracks:[]}};
 work.state=applyAction(work.state,load);work.events.push(load);
 const archive=await createProjectArchive(work);validateProjectBundle(archive);expect(await verifyProjectArchive(archive)).toBe(true);
 const imported=await page.request.post('/api/workspaces/import',{data:archive});expect(imported.ok(),await imported.text()).toBe(true);work=await imported.json();
 const viewed=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'view',payload:{center:1060,span:120,sceneLevel:'sequence',dockOpen:true,geneView:false,camera:null,reducedMotion:true}}});expect(viewed.ok(),await viewed.text()).toBe(true);
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBe(true);return response.json();};
 const baseline=await read(),requests=[],errors=[],unintended=[],nativeReads=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/api\/.*(?:optimize|research|train|generate|alphafold|similarity)/.test(new URL(request.url()).pathname))unintended.push(request.url());});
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
 await page.route('**/api/region?*',route=>{const url=new URL(route.request().url()),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end')),chrom=url.searchParams.get('chrom');requests.push({chrom,start,end,tracks:url.searchParams.get('tracks')});return route.fulfill({json:{genome:'hg38',chrom,start,end,sequence:'C'.repeat(end-start),source:'UCSC',sourceVersion:'controlled-reference-v1',tracks:[],warnings:[],fetchedAt:'2026-10-31T00:00:00Z'}});});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{actor:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();
 const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(editor).toHaveValue(original);await expectWorkspaceSaved(page,layout);
 await page.getByRole('combobox',{name:'Search genome',exact:true}).fill('owned-reference-locus');await page.getByRole('option').filter({hasText:'SIMULATED reference locus B'}).click();
 await expect.poll(async()=>(await read()).state.browseLocation?.chrom).toBe('chr2');await expect(page.locator('.scene')).toHaveAttribute('data-reference-source','owned');
 const preview=page.getByRole('textbox',{name:'Visible reference DNA',exact:true});await expect(preview).toHaveAttribute('readonly','');await expect(preview).toHaveValue('C'.repeat(200));await expect(editor).toHaveValue(original);await expect(editor).not.toBeEditable();
 await withSceneControl(page,'Bases');await expect.poll(async()=>(await read()).state.view.span).toBe(72);
 const sequenceSamples=()=>canvas.evaluate(node=>{const detail={point:[0,0,0],inspectSequenceSamples:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot?.sequenceSamples;});
 await expect.poll(async()=>(await sequenceSamples())?.samples?.length??0).toBeGreaterThan(0);
 let contact;
 for(const sample of (await sequenceSamples()).samples){const snapshot=await inspectSequencePoint(canvas,sample.point),hit=snapshot?.geometry?.hits?.find(hit=>hit.genomicTarget);if(hit?.genomicTarget==='sequence'&&hit.instanceId===sample.instanceId){contact={sample,point:await sequenceScreenPoint(canvas,snapshot)};break;}}
 expect(contact,'Actual current half-bond must be reachable through the original raycaster').toBeTruthy();await page.mouse.click(contact.point.x,contact.point.y);await expect(page.getByText('C \u00b7 G',{exact:true}).first()).toBeVisible();
 const currentContact=await inspectSequencePoint(canvas,contact.sample.point),ctrlPoint=await sequenceScreenPoint(canvas,currentContact);expect(currentContact.geometry.hits.find(hit=>hit.genomicTarget)?.genomicTarget).toBe('sequence');
 await page.keyboard.down('Control');await page.mouse.click(ctrlPoint.x,ctrlPoint.y);await page.keyboard.up('Control');await expect.poll(async()=>(await read()).state.view.span).toBe(36);
 await expectWorkspaceSaved(page,layout);expect(await canvas.evaluate((node,old)=>node===old,originalCanvas)).toBe(true);
 const final=await read();for(const key of ['genome','chrom','start','sequence','reference','sequenceRevision','source','tracks','annotations'])expect(final.state[key],key).toEqual(baseline.state[key]);expect(final.events.filter(event=>['load','edit','annotation','analysis'].includes(event.type))).toEqual(baseline.events.filter(event=>['load','edit','annotation','analysis'].includes(event.type)));
 expect(browsingState(final.state).chrom).toBe('chr2');expect(requests.length).toBeGreaterThan(0);expect(requests.every(query=>query.end>query.start&&query.end-query.start<=100000&&query.tracks==='false')).toBe(true);await testInfo.attach('owned-reference-main-consumers',{body:JSON.stringify({layout,source:await page.locator('.scene').getAttribute('data-reference-source'),workingSequencePreserved:final.state.sequence===original,browsedChrom:browsingState(final.state).chrom,span:final.state.view.span,referenceRequests:requests,nativeShapeHeaders:nativeReads,sequenceSamples:(await sequenceSamples()),sameCanvas:await canvas.evaluate((node,old)=>node===old,originalCanvas),scientificPosts:unintended,errors,qualification:'Real original HTTP/workspace/publication and original current sequence raycaster; external UCSC transport is SIMULATED C payload. No live biological retrieval, general timing, all-input or allocation certificate.'}),contentType:'application/json'});await testInfo.attach('owned-reference-main-canvas-dock',{body:await page.screenshot({path:testInfo.outputPath('owned-reference-main-canvas-dock.png')}),contentType:'image/png'});expect(nativeReads.some(Boolean),'Real workspace HTTP publication must carry original source shape headers').toBe(true);expect(unintended).toEqual([]);expect(errors).toEqual([]);
 // LAST additive keyboard-help gate, after all original source/click/zoom gates.
 const beforeHelp=await read(),scene=page.getByRole('region',{name:'3D genome viewport',exact:true});
 await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();let tabs=0;
 while(tabs<80&&!await scene.evaluate(node=>document.activeElement===node)){await page.keyboard.press('Tab');tabs++;}
 await expect(scene).toBeFocused();expect(await scene.evaluate(node=>node.matches(':focus-visible'))).toBe(true);
 const hint=page.locator('#viewer-keyboard-hint');await expect(hint).toBeVisible();
 const paint=await measureViewerHelpOcclusion(hint),fullGlyphCount=Array.from(await hint.textContent()).filter(character=>character.trim()).length;
 const dock=await page.locator('.studio-bottom-dock').evaluate(node=>{const r=node.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};});
 await testInfo.attach('viewer-help-open-dock-paint',{body:JSON.stringify({layout,tabs,fullGlyphCount,paint,dock,view:beforeHelp.state.view,previewText:await page.getByRole('region',{name:'Visible reference preview',exact:true}).textContent(),scope:'Actual native keyboard focus with the real reference Dock open; full original guidance/Reset and synchronous pointer-probe styles restored exactly.'}),contentType:'application/json'});
 await testInfo.attach('viewer-help-open-dock',{body:await page.screenshot({path:testInfo.outputPath('viewer-help-open-dock.png')}),contentType:'image/png'});
 if(paint.obscured.length)await testInfo.attach('viewer-help-candidate-diagnostic',{body:JSON.stringify({layout,...await inspectViewerHintCandidate(hint)}),contentType:'application/json'});
 expect(paint.glyphs.length).toBe(fullGlyphCount);
 expect(paint.obscured,'Full focused-viewer guidance must not paint behind the visible reference Dock').toEqual([]);
 expect(paint.controls.filter(control=>control.visible&&control.enabled&&!control.nativeHit),'Actual Reset must remain natively hittable with the reference Dock open').toEqual([]);
 for(const probe of paint.probe){expect(probe.after).toEqual(probe.before);expect(probe.restored).toBe(probe.original);}
 const afterHelp=await read();expect(afterHelp.state).toEqual(beforeHelp.state);expect(afterHelp.events).toEqual(beforeHelp.events);expect(afterHelp.revision).toBe(beforeHelp.revision);
 expect(await canvas.evaluate((node,old)=>node===old&&node.isConnected,originalCanvas)).toBe(true);expect(unintended).toEqual([]);expect(errors).toEqual([]);
});
