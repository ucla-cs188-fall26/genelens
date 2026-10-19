import {test,expect} from '@playwright/test';

async function openPrimerPair(pair){
 if(!await pair.evaluate(node=>node.open))await pair.locator('summary').click();
 await expect(pair).toHaveJSProperty('open',true);
}

// Real local worker and real server. Geometry predictions are not wet-lab validation.
for(const layout of ['Studio','Immersive'])for(const template of ['genomic','transcript'])test(`${layout} ${template}: pair highlights preserve the exact analysis target`,async({page},testInfo)=>{
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:'Primer presentation acceptance'}})).json();
 const dna='A'.repeat(40)+'G'.repeat(20)+'C'.repeat(40);
 const tracks=template==='transcript'?[{id:'tx-evidence',kind:'genes',label:'Measured annotation',features:[{id:'tx',name:'tx',start:0,end:100,strand:'+',details:{name:'tx',chrom:'synthetic',strand:'+',txStart:0,txEnd:100,cdsStart:10,cdsEnd:90,exonStarts:'0,60,',exonEnds:'40,100,'}}]}]:[];
 for(const [type,payload] of [['load',{genome:'custom',chrom:'synthetic',start:0,sequence:dna,tracks,source:'SIMULATED'}],['view',{center:50,span:100,sceneLevel:'sequence',dockOpen:true,sequence2d:true,reducedMotion:true,rotation:0,camera:null}]]){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok()).toBeTruthy();work=(await response.json()).workspace;
 }
 await page.addInitScript(({id,userId,layout,template})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:false,orfs:false,guides:false,primers:true,primerLength:15,primerTemplate:template}));
  const Original=Worker;window.primerProbe={submitted:0,latest:null};
  window.Worker=class extends Original{constructor(...args){super(...args);this.targeted=String(args[0]).includes('automatic-analysis.worker');this.addEventListener('message',event=>{if(this.targeted&&event.data.result?.primers)window.primerProbe.latest=event.data.result;});}postMessage(task,...args){if(this.targeted)window.primerProbe.submitted++;return super.postMessage(task,...args);}};
 },{id:work.id,userId:user.id,layout,template});
 await page.goto('/');await expect(page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true})).toHaveAttribute('aria-pressed','true');
 const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');
 const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(editor).toHaveValue(dna);
 await editor.focus();await editor.press('Control+Home');for(let i=0;i<35;i++)await editor.press('ArrowRight');for(let i=0;i<30;i++)await editor.press('Shift+ArrowRight');
 const open=async()=>{await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();};await open();
 const panel=page.getByRole('region',{name:'Automatic local analysis'});await expect(panel.getByText(/^Selection: 30 positions/)).toBeVisible();
 const details=panel.locator('details').filter({has:page.locator('summary').filter({hasText:/^Primer geometry/})});await expect(details.locator('summary').first()).toContainText('ready');
 const before=await page.evaluate(()=>({submitted:window.primerProbe.submitted,target:window.primerProbe.latest.primers.target}));
 if(template==='transcript'){const pair=details.locator('details').filter({has:page.locator('summary').filter({hasText:/^transcript-primer:tx:0:45 /})});await openPrimerPair(pair);await pair.getByRole('button',{name:'Select primer pair transcript-primer:tx:0:45',exact:true}).click();}
 else await details.getByRole('button',{name:/^primer:0:65:/}).click();
 const card=panel.getByRole('article',{name:'Selected primer pair presentation'});await expect(card).toBeVisible();await expect(card).toContainText('analysis target and editable selection are unchanged');
 await expect(panel.getByText(/^Selection: 30 positions/)).toBeVisible();expect(await editor.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([35,65]);
 const graph=page.locator('.sequence-svg');await expect(graph.getByRole('group',{name:/Selected pair · Forward binding/})).toBeVisible();await expect(graph.getByRole('group',{name:/Selected pair · Reverse binding/})).toBeVisible();await expect(graph.getByRole('group',{name:/Selected pair · Amplicon/})).toBeVisible();
 expect(await graph.locator('g[aria-label^="Selected pair"] rect').evaluateAll(nodes=>[...new Set(nodes.map(n=>n.getAttribute('fill')))].sort())).toEqual(['#67e8f9','#f9a8d4','#fcd34d'].sort());
 if(template==='transcript'){await expect(card).toContainText('[0, 40) +');await expect(card).toContainText('[60, 80) +');expect(await graph.getByRole('group',{name:/Selected pair · Amplicon/}).getByRole('button').count()).toBe(2);}
 await page.getByRole('button',{name:'Close automatic context',exact:true}).click();const closeDock=page.getByRole('button',{name:'Close sequence dock',exact:true});await closeDock.focus();await closeDock.press('Enter');await expect(closeDock).toBeHidden();
 const rayAttempts=[];let droppedRayAttempts=0;
 try{
  await expect.poll(async()=>{
   const observation=await canvas.evaluate(node=>{const seen=[],points=[];for(const [part,center] of [['forward',7.5],['reverse',72.5],['amplicon',20]])for(const y of [-3,-3.8,-4.6,-5.4]){const detail={point:[(center-50)/100*22,y,0],inspectGeometry:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const snap=detail.snapshot,rect=node.getBoundingClientRect(),p=snap?.projected;const screen=p?{x:rect.x+(p[0]+1)*rect.width/2,y:rect.y+(1-p[1])*rect.height/2}:null,target=screen?document.elementFromPoint(screen.x,screen.y):null;points.push({part,point:detail.point,projected:p||null,geometry:snap?.geometry||null,screen,canvasRect:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},canvasHit:target===node,target:{tag:target?.tagName||null,className:String(target?.className||'').slice(0,160)}});if(p&&target===node&&snap.geometry?.hits.some(hit=>hit.trackId===`selected-primer-${part}`))seen.push(part);}return {at:performance.now(),hits:[...new Set(seen)].sort(),points};});
   if(rayAttempts.length<50)rayAttempts.push(observation);else droppedRayAttempts++;
   return observation.hits;
  },{timeout:10000}).toEqual(['amplicon','forward','reverse']);
 }finally{await testInfo.attach('selected-primer-ray-readiness',{contentType:'application/json',body:JSON.stringify({layout,template,attempts:rayAttempts,droppedRayAttempts,scope:'Same exact identified tracks and unobstructed canvas criteria, bounded convergence after dock close; not frame presentation evidence.'})});}
 expect(await page.evaluate(()=>window.primerProbe.submitted)).toBe(before.submitted);expect(await page.evaluate(()=>window.primerProbe.latest.primers.target)).toEqual(before.target);
 await open();await panel.getByRole('spinbutton',{name:'Primer length',exact:true}).fill('16');await expect(card).toBeHidden();await expect(page.locator('.scene').getByText(/^Selected pair ·/)).toHaveCount(0);
 await expect(details.locator('summary').first()).toContainText('ready');
 if(template==='transcript'){const pair=details.locator('details').filter({has:page.locator('summary').filter({hasText:/^transcript-primer:tx:0:45 /})});await openPrimerPair(pair);await pair.getByRole('button',{name:'Select primer pair transcript-primer:tx:0:45',exact:true}).click();}else await details.getByRole('button',{name:/^primer:0:65:/}).click();
 await expect(card).toBeVisible();
 // Reject only the explicit edit save: the real worker still computes the draft.
 // A failed save must not resurrect the selected pre-edit candidate.
 await page.route(`**/api/workspaces/${work.id}/events`,async route=>{if(route.request().method()==='POST'&&route.request().postDataJSON()?.type==='edit')return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Intentional save outage'})});return route.continue();});
 await page.getByRole('button',{name:'Close automatic context',exact:true}).click();await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();await expect(editor).toBeVisible();await expect(graph).toBeVisible();await editor.focus();await editor.press('Control+Home');await editor.press('Delete');await editor.press('T');
 await expect(page.locator('.scene').getByText(/^Selected pair ·/)).toHaveCount(0);await open();await expect(card).toBeHidden();await expect(graph.getByRole('group',{name:/Selected pair ·/})).toHaveCount(0);
 const saved=await(await page.request.get(`/api/workspaces/${work.id}`)).json();expect(saved.state.sequence).toBe(dna);expect(saved.events.filter(event=>event.type==='edit')).toHaveLength(0);
});
