import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';

const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const gene={id:'supported-genepred',name:'Supported genePred gene',start:4800,end:6200,strand:'+',details:{txStart:4800,txEnd:6200,exonStarts:'4800,5800,',exonEnds:'5100,6200,',cdsStart:4900,cdsEnd:6000,unknown:{retained:[17,false]}}};
const partCenters=[{kind:'5-prime UTR',coordinate:4850},{kind:'CDS',coordinate:5000},{kind:'CDS',coordinate:5900},{kind:'3-prime UTR',coordinate:6100}];
async function exposeCounts(page){
 const panel=page.getByRole('complementary',{name:'Transcript context fallback',exact:true});
 if(await panel.isVisible()){
  const summary=panel.locator(':scope > details > summary');if(await summary.evaluate(node=>!node.parentElement.open))await summary.click();
  const details=panel.getByRole('group',{name:'Transcript source and display details',exact:true});
  const source=details.locator(':scope > summary');if(await source.evaluate(node=>!node.parentElement.open))await source.click();
 }
 await expect.poll(async()=>{const text=await page.locator('body').innerText();return /4 intersecting transcript parts\s*[\u00b7]\s*4 geometry boxes/.test(text)||text.includes('4 of 4 intersecting parts selected as 3D boxes.');},{message:'The original supported exon/CDS schema must yield four current parts and four selected boxes.'}).toBe(true);
}
async function geometryAt(canvas,view){
 return canvas.evaluate((node,{view,partCenters})=>partCenters.map(part=>{const detail={point:[(part.coordinate-view.center)/view.span*22,2,.05],inspectGeometry:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return {...part,snapshot:detail.snapshot};}),{view,partCenters});
}

for(const layout of ['studio','immersive'])test(`${layout}: supported genePred CDS and UTR boxes retain source span during numeric pan and revoke with source`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED supported genePred source'}}));
 const rows=Array.from({length:6},(_,i)=>({id:'supported-late-'+i,kind:'custom',source:'SIMULATED',features:[{id:'late-feature-'+i,start:5500,end:5550,name:'Late supplied interval '+i}]}));
 const post=async(type,payload)=>{const current=await json(await page.request.get(`/api/workspaces/${work.id}`));return json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:randomUUID(),revision:current.revision,type,payload}}));};
 work=(await post('load',{genome:'custom',chrom:'SIMULATED-supported-genepred',start:0,sequence:'ACGT'.repeat(3000),source:'SIMULATED',tracks:[{id:'supported-genes',kind:'genes',source:'SIMULATED',features:[gene]},...rows]})).workspace;
 const loadedGene=work.state.tracks.find(track=>track.id==='supported-genes').features[0];expect(loadedGene.details).toEqual(gene.details);
 for(const row of rows)await post('overlay',{key:row.id,enabled:false});await post('view',{center:6000,span:4000,sceneLevel:'sequence',geneView:true,dockOpen:false,rotation:0,camera:null});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,suppressTranscriptLayer:true}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:user.id,id:work.id,layout});
 const errors=[],jobs=[],samples=[],metadata=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/^\/api\/(?:optimize|research|train|generate)(?:\/|$)/.test(new URL(request.url()).pathname))jobs.push(request.url());});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first(),marker=page.getByText(/^Gene span 4,801(?:\u2013|-)6,200 bp/).first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('main.main')).toHaveAttribute('data-transcript-preparation','ready');await expect(marker).toBeVisible();await exposeCounts(page);await expectWorkspaceSaved(page,layout);
 const original=await canvas.elementHandle(),baseline=await canvas.boundingBox();let down=false;
 try{
  const geometry=await geometryAt(canvas,{center:6000,span:4000});
  for(const part of geometry)expect(part.snapshot?.geometry?.hits.some(hit=>Number.isInteger(hit.instanceId)&&hit.genomicTarget==='evidence'),`Actual rendered ${part.kind} box at supplied source coordinate ${part.coordinate}`).toBe(true);
  const meshIDs=geometry.map(part=>part.snapshot.geometry.hits.find(hit=>Number.isInteger(hit.instanceId)&&hit.genomicTarget==='evidence').uuid);expect(meshIDs[0]).toBe(meshIDs[3]);expect(meshIDs[1]).toBe(meshIDs[2]);expect(meshIDs[0]).not.toBe(meshIDs[1]);
  await testInfo.attach('supported-parts-raycast',{body:JSON.stringify({layout,geometry}),contentType:'application/json'});await page.screenshot({path:testInfo.outputPath('supported-genepred-before-pan.png')});
  let start;for(const [fx,fy]of[[.68,.62],[.32,.5],[.5,.35]]){const p={x:baseline.x+baseline.width*fx,y:baseline.y+baseline.height*fy};if(p.y+100>=baseline.y+baseline.height-8)continue;if(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,p)){start=p;break;}}expect(start,'ordinary right-button contact must reach original Canvas').toBeTruthy();
  const sample=async stage=>{const box=await marker.boundingBox(),bounds=await canvas.boundingBox();const snapshot=await canvas.evaluate(node=>{const detail={point:[0,2,.05]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot;});const item={stage,marker:box,bounds,camera:snapshot};samples.push(item);expect(box,`known supported source span missing at ${stage}`).toBeTruthy();for(const key of ['x','y','width','height'])expect(Math.abs(bounds[key]-baseline[key])).toBeLessThan(.5);expect(snapshot.position.every(Number.isFinite)).toBe(true);return item;};
  const initialView=page.waitForResponse(response=>{const request=response.request();if(request.method()!=='POST'||new URL(response.url()).pathname!==`/api/workspaces/${work.id}/events`)return false;const operation=request.postDataJSON();return operation?.type==='view'&&operation.payload?.camera?.target?.every(Number.isFinite);});
  await page.mouse.move(start.x,start.y);await page.mouse.down({button:'right'});down=true;await page.mouse.move(start.x+12,start.y+35,{steps:8});await page.waitForTimeout(200);
  const physicalReply=await initialView,physicalRequest=physicalReply.request().postDataJSON(),physicalACK=await json(physicalReply);expect(physicalACK.event).toMatchObject({id:physicalRequest.id,type:'view'});
  // Read the actual save subscription without opening a modal or clicking while
  // the physical right button remains held. No retry or revision substitution.
  await expect(page.locator('.save-state')).toContainText('all changes saved');const committedPose=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(committedPose.events.some(event=>event.id===physicalRequest.id&&event.type==='view')).toBe(true);
  await testInfo.attach('initial-physical-view-commit',{body:JSON.stringify({requestId:physicalRequest.id,eventRevision:physicalACK.event.revision,committedRevision:committedPose.revision}),contentType:'application/json'});const before=await sample('before-metadata');
  const adding=(async()=>{for(const row of rows){const result=await post('track',{id:row.id,pinned:true});metadata.push(result.event);}})();adding.catch(()=>{});
  for(let i=1;i<=8;i++){await page.waitForTimeout(40);const stationary=await sample('stationary-metadata-'+i);expect(Math.abs(stationary.marker.y-before.marker.y)).toBeLessThan(3);}await adding;
  for(let i=1;i<=8;i++){await page.mouse.move(start.x+12+i*2,start.y+35+i*5);await page.waitForTimeout(40);await sample('continued-'+i);}await adding;await page.mouse.up({button:'right'});down=false;
  expect(metadata).toHaveLength(6);const positions=samples.map(sample=>sample.marker.y);expect(positions.at(-1)-before.marker.y).toBeGreaterThan(15);expect(positions.slice(1).every((y,i)=>y>=positions[i]-1)).toBe(true);
  await expectWorkspaceSaved(page,layout);await expect(page.locator('main.main')).toHaveAttribute('data-transcript-preparation','ready');await exposeCounts(page);await page.screenshot({path:testInfo.outputPath('supported-genepred-after-pan.png')});await expect(page.locator('.toast.error')).toHaveCount(0);
  const saved=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(saved.state.tracks.find(track=>track.id==='supported-genes').features[0]).toEqual(loadedGene);for(const key of ['sequence','reference','sequenceRevision','annotations'])expect(saved.state[key]).toEqual(work.state[key]);expect(saved.events.filter(event=>event.type==='track'&&rows.some(row=>row.id===event.payload.id))).toHaveLength(6);
  await post('overlay',{key:'supported-genes',enabled:false});await expect(marker).not.toBeVisible();await expect(page.getByRole('button',{name:/^Supported genePred gene/})).not.toBeVisible();
  await expect.poll(async()=>{const hits=await geometryAt(canvas,saved.state.view);return hits.some(part=>part.snapshot?.geometry?.hits.some(hit=>Number.isInteger(hit.instanceId)&&hit.genomicTarget==='evidence'));},{message:'Revoked source must not retain interactive CDS/UTR boxes.'}).toBe(false);
  expect(await canvas.evaluate((node,old)=>node===old&&node.isConnected,original)).toBe(true);expect(errors).toEqual([]);expect(jobs).toEqual([]);expect((await json(await page.request.get(`/api/workspaces/${work.id}/computation-policies`))).runs).toEqual([]);
 }finally{if(down)await page.mouse.up({button:'right'});await testInfo.attach('supported-genepred-pan-trace',{body:JSON.stringify({layout,samples,metadata,errors,jobs,scope:'real native supplied supported genePred; current part counts plus original read-only raycast; no held ACK, no fabricated response or scientific job; execution pending'}),contentType:'application/json'});await original.dispose();}
});
