import {test,expect} from '@playwright/test';

// Real application/server routes, SIMULATED annotation source. No provider,
// camera/selection injection, scientific job, threshold or retry modification.
for(const layout of ['studio','immersive'])test(`${layout}: conventional exon omission counts preserve same-name transcript identity and deliberate framing`,async({page},testInfo)=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:`SIMULATED exon display budget ${layout}`}});expect(created.ok()).toBeTruthy();let work=await created.json();
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBeTruthy();return response.json();};
 async function command(type,payload){const current=await read(),response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
 const sequence='ACGT'.repeat(200),exonStarts=Array.from({length:129},(_,index)=>100+index*4),exonEnds=exonStarts.map(start=>start+2),trackId='simulated-exon-models';
 const records=['A','B'].map(suffix=>({id:`simulated-record-${suffix}`,name:'SIMULATED shared gene',genome:'custom',chrom:'exon-fixture',start:100,end:614,strand:'+',details:{name:`TX-${suffix}`,exonStarts,exonEnds},provenance:{source:'SIMULATED annotation',track:trackId,sourceVersion:`release-${suffix}`}}));
 const track={id:trackId,label:'SIMULATED transcript models',kind:'genes',source:'SIMULATED annotation',sourceVersion:'catalog-v1',features:records};
 await command('load',{genome:'custom',chrom:'exon-fixture',start:0,sequence,tracks:[track],source:'SIMULATED'});
 // Actual server load normalization labels simulated track evidence honestly;
 // it preserves the declared catalog version and exact transcript provenance.
 const loaded=await read(),loadedTrack=loaded.state.tracks.find(value=>value.id===trackId);
 expect(loadedTrack.source).toBe('SIMULATED');expect(loadedTrack.provenance.source).toBe('SIMULATED');expect(loadedTrack.sourceVersion).toBe('catalog-v1');
 expect(loadedTrack.features).toEqual(records);
 await command('view',{center:400,span:800,sceneLevel:'sequence',dockOpen:false,camera:null,rotation:0});
 const original=structuredClone(work.state),errors=[],scientific=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/optimize\/|\/research\/(rare|tissue|nanopore)$|\/train$|\/generate$|\/alphafold\/(jobs|similarity)$/.test(new URL(request.url()).pathname))scientific.push(request.url());});
 await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false,tracksOpen:true,propertiesOpen:true},immersive:{dockOpen:false,tracksOpen:true,propertiesOpen:true}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:false,orfs:false,guides:false,primers:false}));},{userId:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');
 const graph=page.locator('.track-scroll'),svg=graph.locator('svg.sequence-svg'),disclosure=graph.locator('details.exon-omission-details');
 await expect(svg.locator('[data-exon="true"]')).toHaveCount(256);await expect(svg.locator('g.track-feature')).toHaveCount(2);
 await expect(disclosure.locator('summary')).toHaveText('SIMULATED transcript models: 2 omitted in-view exon boxes across 2 gene/transcript records');await expect(disclosure).toBeVisible();
 await expect(disclosure).toContainText('Source track simulated-exon-models · SIMULATED · version catalog-v1');
 await expect(svg.locator('text').filter({hasText:/omitted/})).toHaveCount(0);
 const first=disclosure.getByRole('button',{name:/TX-A · simulated-exon-models · release-A/}),second=disclosure.getByRole('button',{name:/TX-B · simulated-exon-models · release-B/});
 for(const button of [first,second]){await expect(button).toBeVisible();await expect(button).toContainText('129 in-view exons · 128 displayed · 1 omitted');}
 const placement=await disclosure.evaluate(node=>{const svg=node.parentElement.querySelector('svg'),a=svg.getBoundingClientRect(),b=node.getBoundingClientRect();return {outside:!node.closest('svg'),after:!!(svg.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING),below:b.top>=a.bottom-1};});expect(placement).toEqual({outside:true,after:true,below:true});
 const camera=()=>canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const value=detail.snapshot;return value?{position:value.position,quaternion:value.quaternion,target:value.target,aspect:value.aspect}:null;});
 let pose,priorPose,stable=0;await expect.poll(async()=>{pose=await camera();stable=pose&&JSON.stringify(pose)===JSON.stringify(priorPose)?stable+1:0;priorPose=pose;return stable>=2;}).toBe(true);
 const before=await read(),inspector=page.locator('.inspector.open');await expect(inspector).toBeVisible();
 const field=name=>inspector.locator('.feature-details > div').filter({has:page.getByText(name,{exact:true})}).locator('code');
 async function inspected(suffix){await expect(field('name')).toHaveText(`TX-${suffix}`);await expect(field('exonStarts')).toHaveText(JSON.stringify(exonStarts,null,2));await expect(field('exonEnds')).toHaveText(JSON.stringify(exonEnds,null,2));}
 await first.focus();await first.press('Enter');await inspected('A');await expect.poll(async()=>(await read()).events.slice(before.events.length).filter(event=>event.type==='selection').length).toBe(1);
 expect(await camera()).toEqual(pose);let current=await read();expect(current.state.view.center).toBe(400);expect(current.state.view.span).toBe(800);expect(current.events.slice(before.events.length).map(event=>event.type)).toEqual(['selection']);
 await second.click();await inspected('B');await expect.poll(async()=>(await read()).events.slice(before.events.length).filter(event=>event.type==='selection').length).toBe(2);
 expect(await camera()).toEqual(pose);current=await read();expect(current.state.view.center).toBe(400);expect(current.state.view.span).toBe(800);expect(current.events.slice(before.events.length).map(event=>event.type)).toEqual(['selection','selection']);
 await first.click({modifiers:['Control']});await inspected('A');
 // createEvidenceRecordCommands.focus uses midpoint and max(24,length*1.2).
 await expect.poll(async()=>{const saved=await read();return {center:saved.state.view.center,span:saved.state.view.span};}).toEqual({center:(100+614)/2,span:Math.max(24,(614-100)*1.2)});
 const final=await read();expect(final.state.sequence).toBe(sequence);expect(final.state.reference).toBe(original.reference);expect(final.state.tracks).toEqual(original.tracks);expect(final.state.annotations).toEqual(original.annotations);expect(final.events.slice(before.events.length).filter(event=>event.type==='selection')).toHaveLength(3);expect(final.events.slice(before.events.length).every(event=>['selection','view'].includes(event.type))).toBe(true);expect(final.events.slice(before.events.length).some(event=>event.type==='view'&&event.payload.camera===null)).toBe(true);expect(errors).toEqual([]);expect(scientific).toEqual([]);
 await page.screenshot({path:testInfo.outputPath(`exon-omission-${layout}.png`)});
});
