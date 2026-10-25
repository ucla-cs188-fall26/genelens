// V5 successor: only the exact current chooser name replaces the historical
// V4 label. Original pointer/isoform/source/coordinate/phase/state assertions stay.
import {test,expect} from '@playwright/test';

// Real saved synthetic transcript models and trusted 3D pointer events. Camera
// diagnostics only project known geometry; no injected ray intersections.
for(const layout of ['studio','immersive'])for(const mode of ['Gene','Helix'])test(`A12 v5 ${layout} ${mode}: exact CDS and oriented UTR picks preserve transcript/source/phase`,async({page})=>{
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();let work=await (await page.request.post('/api/workspaces',{data:{name:`A12 v5 ${layout} ${mode}`}})).json();
  const models=[0,-60,60].map((shift,index)=>{const id=`tx-${index}`,exons=[{start:80+shift,end:100+shift},{start:120+shift,end:150+shift}];return {id:`source-${id}`,name:'SAME_GENE',start:80+shift,end:150+shift,strand:'-',anchor:{assembly:'custom',contig:'transcripts',coordinateDomain:'reference',start0:80+shift,end0:150+shift,revision:'fixture-v1'},details:{name:id,exonStarts:exons.map(e=>e.start),exonEnds:exons.map(e=>e.end),cdsStart:90+shift,cdsEnd:140+shift,transcriptModel:{schema:'biolens-transcript-model/1',id,status:'ready',strand:'-',exons,cdsStart:90+shift,cdsEnd:140+shift,cdsSegments:[{start:90+shift,end:100+shift,phase:1,sourceRecordId:`${id}-left-cds`},{start:120+shift,end:140+shift,phase:0,sourceRecordId:`${id}-right-cds`}],stopCodonSegments:[]}}};});
  for(const [type,payload] of [['load',{genome:'custom',chrom:'transcripts',start:0,sequence:'ACGT'.repeat(65),source:'SIMULATED',tracks:[{id:'synthetic-transcripts',kind:'genes',type:'genePred',source:'User import',status:'ready',features:models}]}],['view',{center:115,span:160,sceneLevel:'sequence',geneView:mode==='Gene',rotation:0,dockOpen:false,camera:{position:[0,0,28],target:[0,0,0]}}]]){
    const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
  }
  const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json(),before=structuredClone(work.state),errors=[];
  page.on('pageerror',error=>errors.push(error.message));await page.addInitScript(({id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:layout:${id}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{id:user.id,layout});
  await page.goto('/');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  // Same gene name does not erase isoforms; the explicit chooser retains each.
  const chooser=page.getByRole('combobox',{name:'Inspect transcript models (3)',exact:true});await expect(chooser).toBeVisible();
  for(const id of ['tx-0','tx-1','tx-2'])await expect(chooser.locator('option').filter({hasText:id})).toHaveCount(1);
  for(const [start,end,kind,phase] of [[120,140,'CDS',0],[80,90,'3′ UTR',null],[140,150,'5′ UTR',null]]){
    const y=(mode==='Gene'?2:2.65)-(kind==='CDS'?.15:.05),world=[((start+end)/2-115)/160*22,y,.21];let point;
    await expect.poll(async()=>{
      point=await canvas.evaluate((node,world)=>{const detail={point:world};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const rect=node.getBoundingClientRect(),p=detail.snapshot?.projected;return p?{x:rect.left+(p[0]+1)*rect.width/2,y:rect.top+(1-p[1])*rect.height/2,settled:Math.abs(detail.snapshot.aspect-rect.width/rect.height)<1e-6}:null;},world);return !!point?.settled;
    }).toBe(true);
    expect(await canvas.evaluate((node,point)=>document.elementFromPoint(point.x,point.y)===node,point),'Trusted click must hit unobscured canvas').toBe(true);
    await page.mouse.click(point.x,point.y);
    const card=page.getByRole('article',{name:'Anchored feature details',exact:true});await expect(card).toContainText(`SAME_GENE · tx-0 · ${kind}`);await expect(card).toContainText(`Reference: custom transcripts:${start+1}–${end}`);await expect(card).toContainText('strand -');
    if(phase!==null)await expect(card).toContainText('Declared CDS phase 0');
    await card.getByRole('button',{name:'All source fields',exact:true}).click();
    const inspector=page.locator('.inspection');await expect(inspector).toBeVisible();
    const field=name=>inspector.locator('.feature-details > div').filter({has:page.locator('span').filter({hasText:new RegExp(`^${name}$`)})}).locator('code');
    await expect(field('transcriptId')).toHaveText('tx-0');await expect(field('strand')).toHaveText('-');await expect(field('segmentType')).toHaveText(kind);await expect(field('phase')).toHaveText(String(phase));
    expect(JSON.parse(await field('sourceSegment').textContent())).toEqual({start,end});
    if(phase!==null)expect(JSON.parse(await field('phaseSource').textContent())).toMatchObject({start:120,end:140,sourceRecordId:'tx-0-right-cds'});
    await page.getByRole('button',{name:'Close inspector',exact:true}).click();await card.getByRole('button',{name:'Close feature card',exact:true}).click();
  }
  const after=await read();expect(after.state.sequence).toBe(before.sequence);expect(after.state.tracks).toEqual(before.tracks);expect(after.events.filter(e=>['edit','annotation'].includes(e.type))).toEqual([]);expect(errors).toEqual([]);
});
