import {test,expect} from '@playwright/test';
import {sendChromosomeOverviewJSON} from '../server/workspace-json-publication.js';
import {serializedWorkspaceResponse} from '../tests/helpers/serialized-workspace-response.js';

async function projected(canvas,world){
 let previous,stable=0,result;
 await expect.poll(async()=>{const sample=await canvas.evaluate((node,point)=>{const detail={point};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const p=detail.snapshot?.projected,b=node.getBoundingClientRect();if(!p)return null;const x=b.x+(p[0]+1)*b.width/2,y=b.y+(1-p[1])*b.height/2,hit=document.elementFromPoint(x,y);return {x,y,ready:p.every(Number.isFinite)&&p[2]>=-1&&p[2]<=1&&x>b.left&&x<b.right&&y>b.top&&y<b.bottom&&x>0&&x<innerWidth&&y>0&&y<innerHeight&&(hit===node||node.contains(hit))};},world);if(!sample?.ready){stable=0;return false;}stable=previous&&Math.hypot(previous.x-sample.x,previous.y-sample.y)<=1?stable+1:1;previous=sample;result=sample;return stable>=3;}).toBe(true);return result;
}
async function fixture(page,layout,reference=false){
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json(),created=await page.request.post('/api/workspaces',{data:{name:`Continuous highlight ${layout}`}});expect(created.ok()).toBeTruthy();let work=await created.json();
 // Use the maximum legal working construct; the real load route rejects larger
 // fixtures before any native gesture can run. Preserve the nonzero origin and
 // all cross-level, camera, immutable-anchor and exactly-once assertions below.
 let sequence='ACGT'.repeat(25000),origin=1000,chrom='FASTA|continuous',genome='custom';
 const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();
 const command=async(type,payload)=>{const current=await read(),response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;};
 if(reference){await command('load',{demonstration:true});expect(work.state.sourceManifest?.kind||work.state.manifest?.kind).toBe('bundled-reference-demonstration');expect(work.state.genome).toBe('hg38');({sequence,start:origin,chrom,genome}=work.state);expect(chrom).toBe('chr11');}
 else await command('load',{genome,chrom,start:origin,sequence,source:'SIMULATED',tracks:[]});
 await command('view',{center:origin+sequence.length/2,span:8000000,sceneLevel:reference?'genome':'chromosome',camera:null,dockOpen:false});
 if(reference){
  // Clearly SIMULATED public-source adapters; actual workspace/event routes stay real.
  const sizes={chr11:135086622,chr2:242193529};
  await page.route('**/api/genome/hg38/chromosomes',route=>route.fulfill({json:Object.entries(sizes).map(([name,size])=>({name,size}))}));
  await page.route('**/api/genome/hg38/chromosome-overview?**',route=>{const chrom=new URL(route.request().url()).searchParams.get('chrom');const response=serializedWorkspaceResponse({});sendChromosomeOverviewJSON(response,{genome:'hg38',chrom,size:sizes[chrom],genes:[],bins:[],truncated:false,source:'SIMULATED'});return route.fulfill({headers:Object.fromEntries(response.headers),body:response.wireBody});});
  await page.route('**/api/region?**',route=>{const q=new URL(route.request().url()).searchParams,start=Number(q.get('start')),end=Number(q.get('end'));return route.fulfill({json:{genome:q.get('genome'),chrom:q.get('chrom'),start,end,sequence:'A'.repeat(end-start),source:'SIMULATED',tracks:[],warnings:[]}});});
 }
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');if(reference)await expect(page.getByRole('button',{name:'Select chr2',exact:true})).toBeVisible();await page.getByRole('button',{name:'Highlight interval',exact:true}).click();return {work,sequence,origin,chrom,read,canvas,status:page.getByRole('region',{name:'Highlight status'})};
}
async function shownInterval(status){const text=await status.innerText(),match=text.match(/:([\d,]+)–([\d,]+) ·/);expect(match,text).not.toBeNull();return [Number(match[1].replaceAll(',',''))-1,Number(match[2].replaceAll(',',''))];}
async function capturedOrigin(status,identity,expected){
 const origin=status.getByLabel('Drag origin',{exact:true});await expect(origin).toBeVisible();
 for(const [key,value] of Object.entries(identity))await expect(origin).toHaveAttribute(`data-highlight-${key}`,value);
 const anchor=Number(await origin.getAttribute('data-highlight-anchor'));expect(Number.isSafeInteger(anchor)).toBe(true);if(expected!==undefined)expect(anchor).toBe(expected);
 await expect(origin).toHaveText(`Drag origin: ${identity.domain} · ${identity.assembly} · ${identity.contig}:${(anchor+1).toLocaleString()}`);return anchor;
}
async function viewportGeometry(canvas){
 return canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const rect=node.getBoundingClientRect();return {rect:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},aspect:detail.snapshot.aspect,projection:detail.snapshot.projectionMatrix,pose:detail.snapshot.matrixWorldInverse};});
}
async function trayActionReachable(button,enabled=true){
 await expect(button).toBeVisible();if(enabled)await expect(button).toBeEnabled();else await expect(button).toBeDisabled();
 await expect.poll(()=>button.evaluate(node=>{const rect=node.getBoundingClientRect(),hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);return rect.width>=44&&rect.height>=44&&rect.left>=0&&rect.top>=0&&rect.right<=innerWidth&&rect.bottom<=innerHeight&&(hit===node||node.contains(hit));})).toBe(true);
}
for(const layout of ['studio','immersive']){
 test(`${layout}: native left highlight plus right camera and wheel retains project anchor through chromosome atlas sequence`,async({page},testInfo)=>{
  const f=await fixture(page,layout),from=await projected(f.canvas,[-6,0,.9]),to=await projected(f.canvas,[2,0,.9]);let primary=false,secondary=false;
  try{await page.mouse.move(from.x,from.y);await page.mouse.down();primary=true;await expect(f.status).toContainText('Highlighting');const identity={domain:'project',assembly:'custom',contig:f.chrom},absoluteAnchor=await capturedOrigin(f.status,identity),anchor=absoluteAnchor-f.origin;await page.mouse.move(to.x,to.y,{steps:8});await capturedOrigin(f.status,identity,absoluteAnchor);const cameraBefore=await f.canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot.position;});
   await page.mouse.down({button:'right'});secondary=true;await page.mouse.move(to.x+20,to.y+25,{steps:5});await page.mouse.up({button:'right'});secondary=false;
   await expect.poll(()=>f.canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot.position;})).not.toEqual(cameraBefore);expect((await f.read()).state.annotations).toHaveLength(0);
   await page.mouse.wheel(0,1200);await expect(page.locator('.lod-switch button.active')).toHaveText('Genome');await page.mouse.wheel(0,-1200);await expect.poll(async()=>{const {view}= (await f.read()).state;return {sceneLevel:view.sceneLevel,span:view.span};}).toEqual({sceneLevel:'sequence',span:100000});await expect(page.locator('.lod-switch button.active')).toHaveText('Sequence overview');
   await capturedOrigin(f.status,identity,absoluteAnchor);
   const bounds=await f.canvas.boundingBox();await page.mouse.move(bounds.x+bounds.width*.6,bounds.y+bounds.height*.5,{steps:8});await expect(f.status).toContainText('Highlighting');await capturedOrigin(f.status,identity,absoluteAnchor);const expected=await shownInterval(f.status);await page.mouse.up();primary=false;
   await expect.poll(async()=>(await f.read()).state.annotations.length).toBe(1);const saved=await f.read(),annotation=saved.state.annotations[0];expect(annotation.anchor).toMatchObject({domain:'project',assembly:'custom',contig:f.chrom});expect([annotation.start,annotation.end]).toEqual(expected.map(value=>value-f.origin));expect([annotation.start,annotation.end-1]).toContain(anchor);expect(saved.state.sequence).toBe(f.sequence);expect(saved.events.filter(event=>event.type==='annotation')).toHaveLength(1);expect(saved.events.filter(event=>event.type==='browse')).toHaveLength(0);await f.canvas.screenshot({path:testInfo.outputPath('continuous-project-highlight.png')});
  }finally{if(secondary)await page.mouse.up({button:'right'});if(primary)await page.mouse.up();}
 });
 test(`${layout}: real browse ACK during released reference highlight requires explicit Save and Cancel never submits`,async({page},testInfo)=>{
  const f=await fixture(page,layout,true),originalViewport=page.viewportSize();expect(originalViewport).not.toBeNull();let release,releaseSave;const gate=new Promise(resolve=>{release=resolve;}),saveGate=new Promise(resolve=>{releaseSave=resolve;});let browseIssued=false,annotationIssued=0;
  await page.route(`**/api/workspaces/${f.work.id}/events`,async route=>{if(route.request().method()==='POST'&&route.request().postDataJSON().type==='browse'){browseIssued=true;const response=await route.fetch();await gate;await route.fulfill({response});}else if(route.request().method()==='POST'&&route.request().postDataJSON().type==='annotation'){annotationIssued++;await saveGate;const response=await route.fetch();await route.fulfill({response});}else await route.continue();});
  const from=await projected(f.canvas,[-9.8,.75,1]),to=await projected(f.canvas,[-9.8,-.65,1]);let primary=false;
  try{await page.mouse.move(from.x,from.y);await page.mouse.down();primary=true;await expect(f.status).toContainText('chr2:');const identity={domain:'reference',assembly:'hg38',contig:'chr2'},originalAnchor=await capturedOrigin(f.status,identity);await page.mouse.move(to.x,to.y,{steps:8});await capturedOrigin(f.status,identity,originalAnchor);await page.mouse.wheel(0,-1200);await expect.poll(()=>browseIssued).toBe(true);await capturedOrigin(f.status,identity,originalAnchor);await page.mouse.up();primary=false;
   await expect(f.status).toContainText('Waiting for chr2 navigation');await capturedOrigin(f.status,identity,originalAnchor);const frozen=await shownInterval(f.status);expect((await f.read()).state.annotations).toHaveLength(0);
   const acknowledged=page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith(`/workspaces/${f.work.id}/events`)&&response.request().postDataJSON().type==='browse');release();await(await acknowledged).finished();await expect(f.status.getByRole('button',{name:'Save highlight',exact:true})).toBeVisible();expect((await f.read()).state.annotations).toHaveLength(0);expect(await shownInterval(f.status)).toEqual(frozen);
   await capturedOrigin(f.status,identity,originalAnchor);
   for(const viewport of [{width:1440,height:900},{width:390,height:844},{width:844,height:390},{width:390,height:360},{width:320,height:240}]){
    await page.setViewportSize(viewport);await trayActionReachable(f.status.getByRole('button',{name:'Save highlight',exact:true}));await trayActionReachable(f.status.getByRole('button',{name:'Cancel highlight',exact:true}));await capturedOrigin(f.status,identity,originalAnchor);expect(await shownInterval(f.status)).toEqual(frozen);expect((await f.read()).state.annotations).toHaveLength(0);
   }
   await page.setViewportSize(originalViewport);
   await trayActionReachable(f.status.getByRole('button',{name:'Save highlight',exact:true}));await projected(f.canvas,[-4,0,0]);const beforeSave=await viewportGeometry(f.canvas);
   const saveAcknowledged=page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith(`/workspaces/${f.work.id}/events`)&&response.request().postDataJSON().type==='annotation');
   await f.status.getByRole('button',{name:'Save highlight',exact:true}).click();await expect.poll(()=>annotationIssued).toBe(1);await expect(f.status).toContainText('Saving highlight');expect(await viewportGeometry(f.canvas)).toEqual(beforeSave);await trayActionReachable(f.status.getByRole('button',{name:'Cancel highlight',exact:true}),false);
   // The browser dispatched the real request; the route gate holds it BEFORE
   // server commit (and thus before any legitimate WS publication). No WS is
   // suppressed. Tool exit must retain the viewport and honest request notice.
   await page.getByRole('button',{name:'Orbit molecule',exact:true}).click();await expect(f.status).toContainText('the submitted request may still complete');await trayActionReachable(f.status.getByRole('button',{name:'Dismiss highlight status',exact:true}));expect(await viewportGeometry(f.canvas)).toEqual(beforeSave);expect(annotationIssued).toBe(1);expect((await f.read()).state.annotations).toHaveLength(0);
   releaseSave();await(await saveAcknowledged).finished();await expect.poll(async()=>(await f.read()).state.annotations.length).toBe(1);expect(await viewportGeometry(f.canvas)).toEqual(beforeSave);await trayActionReachable(f.status.getByRole('button',{name:'Dismiss highlight status',exact:true}));let saved=await f.read();expect(saved.state.annotations[0].anchor).toMatchObject({domain:'reference',assembly:'hg38',contig:'chr2',start:frozen[0],end:frozen[1]});expect([frozen[0],frozen[1]-1]).toContain(originalAnchor);expect(saved.state.sequence).toBe(f.sequence);expect(saved.state.chrom).toBe(f.chrom);
   await page.getByRole('button',{name:'Highlight interval',exact:true}).click();
   const start=await projected(f.canvas,[-4,0,0]),end=await projected(f.canvas,[4,0,0]);await page.mouse.move(start.x,start.y);await page.mouse.down();primary=true;await page.mouse.move(end.x,end.y);await page.keyboard.press('Escape');await page.mouse.up();primary=false;await expect(f.status).toContainText('cancelled');saved=await f.read();expect(saved.events.filter(event=>event.type==='annotation')).toHaveLength(1);expect(saved.state.sequence).toBe(f.sequence);await f.canvas.screenshot({path:testInfo.outputPath('released-reference-highlight.png')});
  }finally{release();releaseSave();if(primary)await page.mouse.up();if(originalViewport)await page.setViewportSize(originalViewport);}
 });
}
