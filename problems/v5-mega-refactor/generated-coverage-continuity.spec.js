import {test,expect} from '@playwright/test';
import {applyAction} from '../../shared/model.js';
import {createProjectArchive,verifyProjectArchive} from '../../shared/project-archive.js';
import {validateProjectBundle} from '../../shared/import-format.js';
import {serializedWorkspaceResponse} from '../../tests/helpers/serialized-workspace-response.js';
import {sendChromosomeOverviewJSON} from '../../server/workspace-json-publication.js';
import {WORKSPACE_SHAPE_HEADER} from '../../server/workspace-json-publication.js';
const trackId='gene-span-coverage';
const bins=Array.from({length:20},(_,i)=>({id:'coverage-'+i,start:90000+i*1000,end:91000+i*1000,coverage:(i+5)/25,geneCount:1}));
// Keep genuine200..960bp occupied spans above the original two-pixel bar floor;
// the scalar-height oracle does not pretend subpixel bars bypass that policy.
const genes=bins.map((bin,i)=>({id:'SIMULATED-gene-'+i,name:'SIMULATED gene '+i,start:bin.start,end:bin.start+Math.round(bin.coverage*1000),strand:'+'}));
const features=bins.map(bin=>({...bin,value:bin.coverage}));
const json=async response=>{expect(response.ok(),await response.text()).toBe(true);return response.json();};
// Independent source-bin geometry oracle. Each original gene occupies exactly
// coverage*1000 bases of its disjoint1000bp bin; this is coverage, not expression.
function expectedBars(view){const min=view.center-view.span/2,max=view.center+view.span/2;return features.filter(row=>row.end>min&&row.start<max).map(row=>{const left=Math.max(min,row.start),right=Math.min(max,row.end);return {id:row.id,x:((left+right)/2-view.center)/view.span*22,width:Math.max(.04,(right-left)/view.span*22),height:row.value,y:-3+row.value*.2};});}

for(const layout of ['studio','immersive'])test(`${layout}: counted generated gene-span coverage stays visible through wide tiny zoom`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED generated coverage '+layout}}));
 const events=[['load',{genome:'hg38',chrom:'chr1',start:50000,sequence:'ACGT'.repeat(25000),source:'SIMULATED',tracks:[]}],['view',{center:100000,span:120000,sceneLevel:'sequence',dockOpen:false,geneView:false,rotation:0,camera:null,reducedMotion:true}]];
 for(const [type,payload]of events){const event={id:crypto.randomUUID(),revision:++work.revision,userId:user.id,time:Date.now(),type,payload};work.state=applyAction(work.state,event);work.events.push(event);}
 const archive=await createProjectArchive(work);validateProjectBundle(archive);expect(await verifyProjectArchive(archive)).toBe(true);work=await json(await page.request.post('/api/workspaces/import',{data:archive}));
 const read=async()=>json(await page.request.get('/api/workspaces/'+work.id)),baseline=await read(),errors=[],jobs=[],nativeReads=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/api\/(?:optimize|research|train|generate)(?:\/|$)/.test(new URL(request.url()).pathname))jobs.push(request.url());});page.on('response',response=>{if(new URL(response.url()).pathname==='/api/workspaces/'+work.id&&response.request().method()==='GET')nativeReads.push(response.headers()[WORKSPACE_SHAPE_HEADER.toLowerCase()]);});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 const receipt={layout,trackId,overviewBins:bins.length,scope:'Original verified project archive accepted by real server/native workspace body; SIMULATED counted overview gene-span coverage, no imported numeric track; actual native wheel and CPU scene matrices. No scheduler/currentness injection or GPU frame claim.'};
 let overviewRequested=false,releaseOverview;const overviewGate=new Promise(resolve=>{releaseOverview=resolve;});
 await page.route('**/api/genome/hg38/chromosomes',route=>route.fulfill({json:[{name:'chr1',size:2000000}]}));
 await page.route('**/api/genome/hg38/tracks*',route=>route.fulfill({json:[]}));
 await page.route('**/api/genome/hg38/chromosome-overview?**',async route=>{overviewRequested=true;await overviewGate;const response=serializedWorkspaceResponse({});sendChromosomeOverviewJSON(response,{genome:'hg38',chrom:'chr1',size:2000000,genes,bins,truncated:false,source:'SIMULATED'});await route.fulfill({headers:Object.fromEntries(response.headers),body:response.wireBody});});
 try{
  releaseOverview();await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();
  await canvas.evaluate((node,id)=>{const own=(v,k)=>v&&typeof v==='object'?Object.getOwnPropertyDescriptor(v,k)?.value:undefined;let fiber=own(node,Object.getOwnPropertyNames(node).find(k=>k.startsWith('__reactFiber$'))),scene;for(let depth=0;fiber&&depth<80;depth++,fiber=own(fiber,'return'))for(let h=own(fiber,'memoizedState'),i=0;h&&i<256;i++,h=own(h,'next')){const value=own(own(h,'memoizedState'),'current');if(own(value,'gl')?.domElement===node&&own(value,'scene')?.isScene)scene=own(value,'scene');}
   window.__signalSample=()=>{const meshes=[];scene?.traverse(object=>{if(!object.isInstancedMesh||object.userData?.trackId!==id)return;let visible=true;for(let p=object;p;p=p.parent)if(!p.visible)visible=false;const records=[];for(let i=0;i<object.count;i++){const offset=i*16;records.push({id:object.userData.recordIds?.[i],x:object.instanceMatrix.array[offset+12],y:object.instanceMatrix.array[offset+13],width:Math.abs(object.instanceMatrix.array[offset]),height:Math.abs(object.instanceMatrix.array[offset+5])});}meshes.push({uuid:object.uuid,count:object.count,visible,records});});return {time:performance.now(),sceneFound:!!scene,visibleCount:meshes.filter(x=>x.visible).reduce((n,x)=>n+x.count,0),meshes};};
  },trackId);
  const sample=()=>page.evaluate(()=>window.__signalSample());await expect.poll(async()=>(await sample()).visibleCount).toBeGreaterThan(0);const initial=await sample();expect(initial.sceneFound).toBe(true);expect(initial.visibleCount).toBe(features.length);expect(initial.visibleCount).toBeLessThanOrEqual(160);
  const verify=(snapshot,view)=>{const records=snapshot.meshes.filter(x=>x.visible).flatMap(x=>x.records),expected=expectedBars(view);if(records.length!==expected.length)return false;return expected.every(want=>records.some(got=>got.id===want.id&&Math.abs(got.x-want.x)<1e-4&&Math.abs(got.width-want.width)<1e-4&&Math.abs(got.height-want.height)<1e-4&&Math.abs(got.y-want.y)<1e-4));};
  receipt.initial=await sample();receipt.expectedInitial=expectedBars(baseline.state.view);await expect.poll(async()=>verify(await sample(),baseline.state.view)).toBe(true);receipt.initial=await sample();await expect.poll(()=>overviewRequested).toBe(true);
  await page.evaluate(()=>{window.__signalFrames=[];window.__signalDone=false;const frame=()=>{window.__signalFrames.push(window.__signalSample());if(window.__signalFrames.length<90)requestAnimationFrame(frame);else window.__signalDone=true;};requestAnimationFrame(frame);});
  const bounds=await canvas.boundingBox(),point={x:bounds.x+bounds.width*.8,y:bounds.y+bounds.height*.35};await page.mouse.move(point.x,point.y);expect(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,point)).toBe(true);releaseOverview();await page.mouse.wheel(0,-20);
  await expect.poll(async()=>(await read()).state.view.span).toBeLessThan(120000);await expect.poll(()=>page.evaluate(()=>window.__signalDone)).toBe(true);
  await expect(page.locator('.scene-evidence-spatial-title').filter({hasText:/Observed gene-span coverage \(not expression\)/}).first()).toBeVisible();receipt.coverageNotExpressionCaption=true;const final=await read();expect(final.state.view.sceneLevel).toBe('sequence');expect(final.state.view.span).toBeGreaterThan(100000);await expect.poll(async()=>verify(await sample(),final.state.view)).toBe(true);receipt.final=await sample();receipt.finalView=final.state.view;receipt.frames=await page.evaluate(()=>window.__signalFrames);
  await testInfo.attach('generated-coverage-native-observations',{body:JSON.stringify(receipt),contentType:'application/json'});
  expect(receipt.frames.every(frame=>frame.sceneFound&&frame.visibleCount>0)).toBe(true);expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);for(const key of ['sequence','reference','sequenceRevision','annotations','tracks','analyses','researchRuns'])expect(final.state[key]).toEqual(baseline.state[key]);expect(final.events.slice(baseline.events.length).every(event=>event.type==='view')).toBe(true);expect(errors).toEqual([]);expect(jobs).toEqual([]);expect(nativeReads.length).toBeGreaterThan(0);expect(nativeReads.every(Boolean)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('generated-coverage-'+layout+'.png')});await originalCanvas.dispose();
 }finally{releaseOverview();await testInfo.attach('generated-coverage-native-final',{body:JSON.stringify({...receipt,errors,jobs,nativeReads}),contentType:'application/json'});}
});

