import {test,expect} from '@playwright/test';

// Real application/server routes, SIMULATED annotation source. No provider,
// camera/selection injection, scientific job, threshold or retry modification.
for(const layout of ['studio','immersive'])test(`${layout}: long exon omission list retains native scrolling without genomic navigation`,async({page},testInfo)=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:`SIMULATED exon display budget ${layout}`}});expect(created.ok()).toBeTruthy();let work=await created.json();
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBeTruthy();return response.json();};
 async function command(type,payload){const current=await read(),response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
 const sequence='ACGT'.repeat(200),exonStarts=Array.from({length:129},(_,index)=>100+index*4),exonEnds=exonStarts.map(start=>start+2),trackId='simulated-exon-models';
 const records=Array.from({length:12},(_,index)=>String(index+1)).map(suffix=>({id:`simulated-record-${suffix}`,name:'SIMULATED shared gene',genome:'custom',chrom:'exon-fixture',start:100,end:614,strand:'+',details:{name:`TX-${suffix}`,exonStarts,exonEnds},provenance:{source:'SIMULATED annotation',track:trackId,sourceVersion:`release-${suffix}`}}));
 const track={id:trackId,label:'SIMULATED transcript models',kind:'genes',source:'SIMULATED annotation',sourceVersion:'catalog-v1',features:records};
 await command('load',{genome:'custom',chrom:'exon-fixture',start:0,sequence,tracks:[track],source:'SIMULATED'});
 await command('view',{center:400,span:800,sceneLevel:'sequence',dockOpen:false,camera:null,rotation:0});
 const original=structuredClone(work.state),errors=[],scientific=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/optimize\/|\/research\/(rare|tissue|nanopore)$|\/train$|\/generate$|\/alphafold\/(jobs|similarity)$/.test(new URL(request.url()).pathname))scientific.push(request.url());});
 await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false,tracksOpen:true,propertiesOpen:true},immersive:{dockOpen:false,tracksOpen:true,propertiesOpen:true}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:false,orfs:false,guides:false,primers:false}));},{userId:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');

 const graph=page.locator('.track-scroll'),svg=graph.locator('svg.sequence-svg'),disclosure=graph.locator('details.exon-omission-details'),list=disclosure.locator('ul');
 await expect(disclosure.locator('summary')).toHaveText('SIMULATED transcript models: 12 omitted in-view exon boxes across 12 gene/transcript records');
 await expect(list.getByRole('button')).toHaveCount(12);await list.scrollIntoViewIfNeeded();await expect(list).toBeVisible();
 for(let index=0;index<12;index++){
  const label=list.getByRole('button').nth(index);
  await expect(label).toContainText(`TX-${index+1} · simulated-exon-models · release-${index+1}`);
  await expect(label).toContainText('129 in-view exons · 128 displayed · 1 omitted');
 }
 const dimensions=await list.evaluate(node=>({clientHeight:node.clientHeight,scrollHeight:node.scrollHeight,scrollTop:node.scrollTop}));
 expect(dimensions.clientHeight).toBeLessThanOrEqual(220);expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight);expect(dimensions.scrollTop).toBe(0);
 const camera=()=>canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const value=detail.snapshot;return value?{position:value.position,quaternion:value.quaternion,target:value.target,aspect:value.aspect}:null;});
 let pose,previousPose,stable=0;await expect.poll(async()=>{pose=await camera();stable=pose&&JSON.stringify(pose)===JSON.stringify(previousPose)?stable+1:0;previousPose=pose;return stable>=2;}).toBe(true);
 const before=await read();await list.hover();
 // Observe the actual trusted native wheel after bubbling/default action. The
 // two frame callbacks are an observation barrier, not synthetic scrolling.
 await list.evaluate(node=>{node.__wheelReceipt=null;node.addEventListener('wheel',event=>{requestAnimationFrame(()=>requestAnimationFrame(()=>{node.__wheelReceipt={trusted:event.isTrusted,defaultPrevented:event.defaultPrevented,deltaY:event.deltaY,scrollTop:node.scrollTop};}));},{once:true,passive:true});});
 await page.mouse.wheel(0,120);
 await expect.poll(()=>list.evaluate(node=>node.__wheelReceipt)).not.toBeNull();
 const receipt=await list.evaluate(node=>node.__wheelReceipt);expect(receipt.trusted).toBe(true);expect(receipt.defaultPrevented).toBe(false);expect(receipt.deltaY).toBeGreaterThan(0);expect(receipt.scrollTop).toBeGreaterThan(0);
 await expect(list.getByRole('button').last()).toHaveText(/TX-12.*129 in-view exons.*128 displayed.*1 omitted/);
 expect(await camera()).toEqual(pose);
 const after=await read();expect(after.state.view).toEqual(before.state.view);expect(after.events.slice(before.events.length)).toEqual([]);
 expect(after.state.sequence).toBe(sequence);expect(after.state.reference).toBe(original.reference);expect(after.state.tracks).toEqual(original.tracks);expect(after.state.annotations).toEqual(original.annotations);expect(errors).toEqual([]);expect(scientific).toEqual([]);
 await testInfo.attach('native-exon-list-wheel',{body:JSON.stringify({layout,dimensions,receipt,view:after.state.view},null,2),contentType:'application/json'});
 await page.screenshot({path:testInfo.outputPath('exon-list-wheel-'+layout+'.png')});
});

