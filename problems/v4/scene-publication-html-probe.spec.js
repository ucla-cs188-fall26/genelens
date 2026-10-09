import {test,expect} from '@playwright/test';

// Diagnostic only: neither presence nor absence of a sampled mismatch is an
// acceptance assertion. Preconditions ensure actual identified scene geometry.
for(const layout of ['Studio','Immersive'])test(`${layout} settings: stationary-pointer Html publication observation`,async({page},testInfo)=>{
 const operation='settings';
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();let work=await(await page.request.post('/api/workspaces',{data:{name:'Scene publication diagnostic'}})).json();
 const sequence=('A'.repeat(20)+'AGG').repeat(5);
 for(const [type,payload]of [['load',{genome:'custom',chrom:'publication-probe',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:sequence.length/2,span:sequence.length,sceneLevel:'sequence',dockOpen:true,reducedMotion:true,rotation:0,camera:null}]]){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok()).toBeTruthy();work=(await response.json()).workspace;
 }
 await page.addInitScript(({owner,userId,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:owner}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',guides:true,primers:false,orfs:false}));
  const Original=Worker,control=window.scenePublicationWorker={armed:false,held:[],latest:null,release(){this.armed=false;for(const row of this.held.splice(0)){row.worker.releasing=true;row.worker.dispatchEvent(new MessageEvent('message',{data:row.data}));row.worker.releasing=false;}}};
  window.Worker=class extends Original{constructor(...args){super(...args);this.targeted=String(args[0]).includes('automatic-analysis.worker');this.inputs=new Map();this.addEventListener('message',event=>{if(!this.targeted||this.releasing||this.inputs.get(event.data.id)?.owner!==owner)return;if(control.armed){event.stopImmediatePropagation();control.held.push({worker:this,data:event.data});}else control.latest={range:this.inputs.get(event.data.id).range,guides:event.data.result?.guides?.candidates.slice(0,16)||[]};});}postMessage(task,...rest){if(this.targeted)this.inputs.set(task.id,task.input);return super.postMessage(task,...rest);}};
 },{owner:work.id,userId:user.id,layout});
 let preflight=null;
 try{
  await page.goto('/');await expect(page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true})).toHaveAttribute('aria-pressed','true');
  const canvas=page.locator('.scene canvas'),editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(editor).toHaveValue(sequence);
  await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();const panel=page.getByRole('region',{name:'Automatic local analysis'});
  await editor.focus();await editor.press('Control+a');await expect.poll(()=>editor.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([0,sequence.length]);await expect(panel.getByText(new RegExp(`^Selection: ${sequence.length} positions`))).toBeVisible();await expect(panel.getByRole('status').first()).toContainText('ready');
  preflight=await canvas.evaluate((node,length)=>{
   const candidates=window.scenePublicationWorker.latest?.guides||[],attempts=[];
   for(const candidate of candidates.slice(0,8))for(const y of [-3,-3.8,-4.6,-5.4]){
    const point=[(((candidate.start+candidate.end)/2-length/2)/length)*22,y,0],detail={point,inspectGeometry:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const snapshot=detail.snapshot;attempts.push({point,geometry:snapshot?.geometry});
    const rect=node.getBoundingClientRect(),projected=snapshot?.projected;if(!projected||snapshot.geometry?.truncated)continue;
    const screen={x:rect.x+(projected[0]+1)*rect.width/2,y:rect.y+(1-projected[1])*rect.height/2};
    if(document.elementFromPoint(screen.x,screen.y)===node&&snapshot.geometry.hits.some(hit=>hit.trackId==='automatic-guides'&&hit.recordId===candidate.id))return {point,candidate:{id:candidate.id,start:candidate.start,end:candidate.end},screen,geometry:snapshot.geometry,attempts};
   }return {point:null,attempts};
  },sequence.length);
  expect(preflight.point,'A real identified old guide must be raycastable on unobstructed canvas before observing').toBeTruthy();
  await page.mouse.move(preflight.screen.x,preflight.screen.y);
  const tooltip=page.getByRole('tooltip');
  await expect(tooltip).toBeVisible();await expect(tooltip).toContainText('Local guide candidates');
  const laneLabel=page.locator('.scene span').filter({hasText:/^custom .*Local guide candidates .*observed records/});
  await expect(laneLabel).toHaveCount(1);await expect(laneLabel).toBeVisible();
  await panel.getByLabel('Local guide candidates',{exact:true}).focus();
  await expect(tooltip).toBeVisible();await expect(laneLabel).toBeVisible();
  preflight.dom=await page.evaluate(()=>{
   const tooltip=document.querySelector('.molecule-tooltip'),label=[...document.querySelectorAll('.scene span')].find(node=>/^custom .*Local guide candidates .*observed records/.test(node.textContent));
   window.sceneHtmlNodes={tooltip,label};
   return {tooltipText:tooltip?.textContent,labelText:label?.textContent,focusedLabel:document.activeElement?.closest('label')?.textContent};
  });
  await page.evaluate(({point,recordId,sequence,operation,layout})=>{
   const node=document.querySelector('.scene canvas'),editor=document.querySelector('.studio-bottom-dock textarea[aria-label="Edit DNA bases directly"]');
   const control=window.scenePublicationProbe={start:performance.now(),samples:[],done:false,reason:null,errors:[],raf:null,stop(reason){if(this.done)return;this.done=true;this.reason=reason;this.end=performance.now();cancelAnimationFrame(this.raf);}};
   window.__BIOLENS_COMMIT_DIAGNOSTIC__={enabled:true,records:[],triggers:[],operationId:`${layout}-${operation==='range'?'key':'click'}-1`};window.scenePublicationWorker.armed=true;
   const visibility=node=>{
    if(!node)return {present:false,visible:false};
    const style=getComputedStyle(node),rect=node.getBoundingClientRect();
    return {present:node.isConnected,visible:node.isConnected&&node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&rect.width>0&&rect.height>0,hidden:node.hidden,ariaHidden:node.getAttribute('aria-hidden'),display:style.display,visibility:style.visibility,opacity:style.opacity};
   };
   control.pointerEvents=[];control.pointerDropped=0;
   const pointer=event=>{if(control.pointerEvents.length<64)control.pointerEvents.push({type:event.type,at:performance.now(),x:event.clientX,y:event.clientY,trusted:event.isTrusted});else control.pointerDropped++;};
   for(const type of ['pointermove','pointerout'])node.addEventListener(type,pointer);
   control.cleanup=()=>{for(const type of ['pointermove','pointerout'])node.removeEventListener(type,pointer);};
   control.domBefore={tooltip:visibility(window.sceneHtmlNodes.tooltip),label:visibility(window.sceneHtmlNodes.label)};
   let absent=0;
   const sample=()=>{try{
    const now=performance.now(),detail={point,inspectGeometry:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const local={expectedSequence:sequence,requestedAt:now};window.dispatchEvent(new CustomEvent('biolens:local-analysis-snapshot',{detail:local}));
    const checkbox=[...document.querySelectorAll('.automatic-analysis label')].find(label=>label.textContent.trim()==='Local guide candidates')?.querySelector('input');
    const range=editor?[editor.selectionStart,editor.selectionEnd]:null,changed=operation==='range'?range?.[0]===0&&range?.[1]===sequence.length-1:checkbox?.checked===false;
    const geometry=detail.snapshot?.geometry,oldGuide=!!geometry?.hits.some(hit=>hit.trackId==='automatic-guides'&&hit.recordId===recordId);
    const dom={tooltip:visibility(window.sceneHtmlNodes.tooltip),label:visibility(window.sceneHtmlNodes.label),visibleTooltips:[...document.querySelectorAll('.molecule-tooltip')].filter(n=>visibility(n).visible).length,visibleGuideLabels:[...document.querySelectorAll('.scene span')].filter(n=>/^custom .*Local guide candidates .*observed records/.test(n.textContent)&&visibility(n).visible).length};
    const row={at:now,requestedChanged:changed,range,guidesEnabled:checkbox?.checked??null,local:local.snapshot||null,geometry:geometry||null,oldGuide,dom};control.samples.push(row);
    absent=changed&&local.snapshot?.status==='pending'&&geometry&&!geometry.truncated&&!oldGuide&&!dom.tooltip.visible&&!dom.label.visible&&dom.visibleTooltips===0&&dom.visibleGuideLabels===0?absent+1:0;
    if(absent>=2)return control.stop('observed-pending-and-old-guide-absent-two-raf-samples');
    if(control.samples.length>=120||now-control.start>=2500)return control.stop('incomplete-hard-cap');
    control.raf=requestAnimationFrame(sample);
   }catch(error){control.errors.push(String(error).slice(0,1000));control.stop('incomplete-error');}};
   control.raf=requestAnimationFrame(sample);
  },{point:preflight.point,recordId:preflight.candidate.id,sequence,operation,layout});
  // No sleeps/polling between arming and the trusted input.
  await panel.getByLabel('Local guide candidates',{exact:true}).press('Space');
  await page.waitForFunction(()=>window.scenePublicationProbe?.done,{},{timeout:5000});
 }finally{
  const report=await page.evaluate(()=>{const probe=window.scenePublicationProbe;probe?.stop('incomplete-test-finally');probe?.cleanup?.();const collector=window.__BIOLENS_COMMIT_DIAGNOSTIC__;if(collector)collector.enabled=false;return {probe:probe?{start:probe.start,end:probe.end,reason:probe.reason,samples:probe.samples,errors:probe.errors,domBefore:probe.domBefore,pointerEvents:probe.pointerEvents,pointerDropped:probe.pointerDropped}:null,triggers:collector?.triggers||[],triggerDrops:collector?.triggersDropped||0,heldResponses:window.scenePublicationWorker?.held.length||0};}).catch(error=>({unavailable:String(error)}));
  await testInfo.attach('scene-publication-stationary-html',{contentType:'application/json',body:JSON.stringify({layout,operation,preflight,report,instrumented:true,scope:'Stationary pointer after positive normal hover; keyboard Space changes settings. DOM visibility and RAF sampling of scene raycast state, not photons or completed renderer frames. A positive sample demonstrates raycastable geometry at that instant; absence cannot exclude shorter unsampled intervals. Worker computation real; response delivery held.'})});
  await page.evaluate(()=>window.scenePublicationWorker?.release()).catch(()=>{});
 }
});


