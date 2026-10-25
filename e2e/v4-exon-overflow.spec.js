import {test,expect} from '@playwright/test';
import {readOriginalMetadataFieldText} from './helpers/original-metadata-ui.js';
import {transcriptSourceIdentity} from '../shared/transcript-display.js';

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
 // Observe the original 3D context before ordinary inspections change it.
 // No DOM, camera, pick, style, focus or scientific state is modified.
 const readTranscriptContext=()=>page.evaluate(()=>{
  const scene=document.querySelector('.scene'),canvas=scene.querySelector('canvas'),rect=node=>{const r=node.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
  const capture=(node,kind)=>{const style=getComputedStyle(node),backgrounds=[];let parent=node;for(let i=0;parent&&i<8;i++,parent=parent.parentElement){const css=getComputedStyle(parent);backgrounds.push({tag:parent.tagName,color:css.color,backgroundColor:css.backgroundColor,backgroundImage:css.backgroundImage,opacity:css.opacity});}return {kind,text:node.innerText.slice(0,2000),rect:rect(node),color:style.color,backgroundColor:style.backgroundColor,fontSize:style.fontSize,fontWeight:style.fontWeight,display:style.display,visibility:style.visibility,opacity:style.opacity,backgrounds};};
  const names=[...scene.querySelectorAll('button')].filter(node=>/SIMULATED shared gene.*TX-[AB]/.test(node.innerText)).slice(0,20).map(node=>capture(node,'model-name'));
  const parts=[...scene.querySelectorAll('label')].filter(node=>node.querySelector('select[aria-label^="Inspect parts of "]')).slice(0,20).map(node=>({...capture(node,'part-controls'),pagination:node.querySelector(':scope > span')?.innerText??null,nextDisabled:node.querySelector('button[aria-label="Next overflow records"]')?.disabled??null,selects:[...node.querySelectorAll('select')].map(select=>({name:select.getAttribute('aria-label'),options:select.options.length,first:select.options[1]?.textContent,last:select.options[select.options.length-1]?.textContent}))}));
  const panel=scene.querySelector('.scene-transcript-context'),fallback=document.querySelector('.transcript-context-fallback');
  const bounds=rect(canvas),root=scene.closest('[data-scene-popup-root]')||document,dock=root.querySelector('.studio-bottom-dock'),inspector=root.querySelector('.inspector'),d=dock?rect(dock):null,p=inspector?rect(inspector):null;
  return {scope:'Read-only coordinated transcript controls; not GPU/paint/contrast certification',canvas:bounds,usable:{left:bounds.left+Math.min(60,bounds.width/5),top:bounds.top+40,right:p?.width&&p.left>bounds.left&&p.left<bounds.right&&p.bottom>bounds.top?p.left-8:bounds.right-12,bottom:d?.width&&d.height&&d.top<bounds.bottom&&d.bottom>bounds.top?Math.max(bounds.top+80,d.top-8):bounds.bottom-40},panel:panel?capture(panel,'coordinated-panel'):null,fallback:fallback?capture(fallback,'conventional-fallback'):null,names,parts,contrast:'Computed styles/ancestor backgrounds retained only. Transparent WebGL/composited backgrounds are unresolved; no invented contrast ratio or acceptance.'};
 });
 let transcriptContext=null,previousContext=null,stableContext=0;
 await expect.poll(async()=>{
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));
  const next=await readTranscriptContext(),ready=next.panel?next.names.length===2&&next.parts.length===2&&['A','B'].every(suffix=>next.names.some(node=>node.text.includes(`TX-${suffix}`))):!!next.fallback;
  const key=JSON.stringify(next);stableContext=ready&&key===previousContext?stableContext+1:0;previousContext=key;transcriptContext=next;return stableContext;
 }).toBeGreaterThanOrEqual(3);
 await testInfo.attach('initial-transcript-context-readonly',{body:JSON.stringify({layout,...transcriptContext},null,2),contentType:'application/json'});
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
 const field=name=>readOriginalMetadataFieldText(inspector,name);
 async function inspected(suffix){expect(await field('name')).toBe(`TX-${suffix}`);expect(await field('exonStarts')).toBe(JSON.stringify(exonStarts,null,2));expect(await field('exonEnds')).toBe(JSON.stringify(exonEnds,null,2));}
 await first.focus();await first.press('Enter');await inspected('A');await expect.poll(async()=>(await read()).events.slice(before.events.length).filter(event=>event.type==='selection').length).toBe(1);
 expect(await camera()).toEqual(pose);let current=await read();expect(current.state.view.center).toBe(400);expect(current.state.view.span).toBe(800);expect(current.events.slice(before.events.length).map(event=>event.type)).toEqual(['selection']);
 await second.click();await inspected('B');await expect.poll(async()=>(await read()).events.slice(before.events.length).filter(event=>event.type==='selection').length).toBe(2);
 expect(await camera()).toEqual(pose);current=await read();expect(current.state.view.center).toBe(400);expect(current.state.view.span).toBe(800);expect(current.events.slice(before.events.length).map(event=>event.type)).toEqual(['selection','selection']);
 await first.click({modifiers:['Control']});await inspected('A');
 // createEvidenceRecordCommands.focus uses midpoint and max(24,length*1.2).
 await expect.poll(async()=>{const saved=await read();return {center:saved.state.view.center,span:saved.state.view.span};}).toEqual({center:(100+614)/2,span:Math.max(24,(614-100)*1.2)});
 const final=await read();expect(final.state.sequence).toBe(sequence);expect(final.state.reference).toBe(original.reference);expect(final.state.tracks).toEqual(original.tracks);expect(final.state.annotations).toEqual(original.annotations);expect(final.events.slice(before.events.length).filter(event=>event.type==='selection')).toHaveLength(3);expect(final.events.slice(before.events.length).every(event=>['selection','view'].includes(event.type))).toBe(true);expect(final.events.slice(before.events.length).some(event=>event.type==='view'&&event.payload.camera===null)).toBe(true);expect(errors).toEqual([]);expect(scientific).toEqual([]);
 // The immutable ded5c10 baseline retains its independent-control overlap
 // failure. Successor assertions follow ALL original actions above: one
 // bounded scroll panel OR explicit conventional fallback, never world labels
 // silently discarded to make a rectangle assertion pass.
 if(transcriptContext.panel){
  expect(transcriptContext.names).toHaveLength(2);expect(transcriptContext.parts).toHaveLength(2);
  for(const suffix of ['A','B'])expect(transcriptContext.names.some(node=>node.text.includes(`TX-${suffix}`))).toBe(true);
  const panel=transcriptContext.panel;expect(panel.rect.width).toBeGreaterThan(0);expect(panel.rect.height).toBeGreaterThan(0);expect(panel.rect.left).toBeGreaterThanOrEqual(transcriptContext.usable.left);expect(panel.rect.top).toBeGreaterThanOrEqual(transcriptContext.usable.top);expect(panel.rect.right).toBeLessThanOrEqual(transcriptContext.usable.right);expect(panel.rect.bottom).toBeLessThanOrEqual(transcriptContext.usable.bottom);
  for(const node of transcriptContext.parts){expect(node.text).toMatch(/parts of SIMULATED shared gene.*\(129\)/);expect(node.selects).toHaveLength(1);expect(node.selects[0].options).toBe(101);expect(node.pagination).toMatch(/1\s*\/\s*2/);expect(node.nextDisabled).toBe(false);}
  const controls=[...transcriptContext.names,...transcriptContext.parts];for(let i=0;i<controls.length;i++)for(let j=i+1;j<controls.length;j++){const a=controls[i].rect,b=controls[j].rect;expect(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top,`Coordinated transcript controls ${i}/${j} must not overlap`).toBe(false);}
 }else{expect(transcriptContext.fallback).not.toBeNull();expect(transcriptContext.fallback.text).toContain('2 transcript models');expect(transcriptContext.fallback.text).toContain('256 of 258 intersecting parts');}

 // Fixed short viewport exercises the ACTUAL App report→outside-scene entry→
 // Inspector path. No forced CSS obstacles, state injection or viewport hunt.
 const beforeSmall=await read(),beforeSmallPose=await camera();await page.setViewportSize({width:900,height:340});
 const fallback=page.getByRole('complementary',{name:'Transcript context fallback'});await expect(fallback).toBeVisible();await expect(page.locator('.scene-transcript-context')).toHaveCount(0);await expect(fallback).toContainText('No clear space');
 let shortContext=null,previousShort=null,shortStable=0;await expect.poll(async()=>{await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));shortContext=await readTranscriptContext();const key=JSON.stringify(shortContext);shortStable=shortContext.fallback&&key===previousShort?shortStable+1:0;previousShort=key;return shortStable;}).toBeGreaterThanOrEqual(3);
 expect(shortContext.canvas.width).toBeGreaterThan(0);expect(shortContext.canvas.height).toBeGreaterThan(0);const afterSmall=await read();expect(afterSmall.events).toEqual(beforeSmall.events);expect(afterSmall.state.view).toEqual(beforeSmall.state.view);const shortPose=await camera();expect({position:shortPose.position,quaternion:shortPose.quaternion,target:shortPose.target}).toEqual({position:beforeSmallPose.position,quaternion:beforeSmallPose.quaternion,target:beforeSmallPose.target});
 await testInfo.attach('short-viewport-transcript-fallback',{body:JSON.stringify({layout,...shortContext},null,2),contentType:'application/json'});
 const modelChoice=fallback.getByRole('combobox',{name:'Inspect current transcript models (2)'});await expect(modelChoice.locator('option')).toHaveCount(3);await expect(modelChoice.locator('option').nth(1)).toContainText('TX-A');await expect(modelChoice.locator('option').nth(2)).toContainText('TX-B');
 // Native picker navigation only. The final commit must carry Ctrl when
 // framing; unlike Ctrl+End alone it is an explicit dropdown acceptance.
 async function chooseLast(select,{ctrl=false}={}){if(ctrl)await page.keyboard.down('Control');try{await select.click();await page.keyboard.press('End');await page.keyboard.press('Enter');}finally{if(ctrl)await page.keyboard.up('Control');}}
 const selections=async()=>(await read()).events.filter(event=>event.type==='selection').length;
 let count=await selections();await chooseLast(modelChoice);await inspected('B');await expect.poll(selections).toBe(count+1);expect((await read()).state.view).toEqual(beforeSmall.state.view);expect(await camera()).toEqual(shortPose);
 const inspection=inspector.locator('.transcript-part-inspection');await expect(inspection.locator('summary')).toHaveText('Original transcript parts (129)');await expect(inspection).toContainText('TX-B');await expect(inspection).toContainText('release-B');
 const partChoice=inspection.getByRole('combobox',{name:/^Inspect original parts of .*TX-B.*\(129\)$/});await expect(partChoice.locator('option')).toHaveCount(101);await inspection.getByRole('button',{name:'Next overflow records'}).click();await expect(partChoice.locator('option')).toHaveCount(30);await expect(partChoice.locator('option').first()).toHaveText('Choose record to inspect');await expect(partChoice.locator('option').nth(1)).toHaveAttribute('value','100');await expect(partChoice.locator('option').last()).toHaveAttribute('value','128');await expect(partChoice.locator('option').last()).toContainText('613–614');await expect(inspection.getByRole('button',{name:'Next overflow records'})).toBeDisabled();
 // Passive diagnostic only: native popup commands are not evidence that the
 // same modifier-bearing events reached the actual React select handlers.
 // Scope is this exact current Inspector chooser, including its replacement
 // node if the same source control remounts; no scientific/DOM-wide payload.
 await partChoice.evaluate(node=>{
  const slot='__biolensTranscriptChooserObserver';if(Object.hasOwn(window,slot))throw new Error('Chooser observer already installed');
  const name=node.getAttribute('aria-label'),nodes=new WeakMap(),events=new WeakMap(),rows=[],errors=[],listeners=[];let nextNode=0,nextEvent=0,dropped=0,stopped=false;
  const id=(map,value,next)=>{if(!map.has(value))map.set(value,next());return map.get(value);};
  const record=event=>{if(stopped)return;const target=event.target;if(!(target instanceof HTMLSelectElement)||target.getAttribute('aria-label')!==name||!target.closest('.inspector .transcript-part-inspection'))return;if(rows.length>=200){dropped++;return;}try{rows.push({eventId:id(events,event,()=>++nextEvent),nodeId:id(nodes,target,()=>++nextNode),type:event.type,phase:event.eventPhase,trusted:event.isTrusted,key:typeof event.key==='string'?event.key.slice(0,32):null,ctrl:event.ctrlKey===true,alt:event.altKey===true,shift:event.shiftKey===true,meta:event.metaKey===true,value:target.value.slice(0,8),timeStamp:event.timeStamp,observedAt:performance.now()});}catch(error){if(errors.length<4)errors.push(String(error.message).slice(0,160));}};
  for(const type of ['pointerdown','keydown','keyup','input','change','focus','blur'])for(const capture of [true,false]){document.addEventListener(type,record,{capture,passive:true});listeners.push([type,capture]);}
  const inspector=node.closest('.inspector'),metadataNodes=new WeakMap(),metadataRows=[],metadataEvents=['pointerdown','pointerup','click','toggle','focusin','keydown'];let metadataNext=0,metadataDropped=0;
  const metadataRoot=()=>[...inspector.querySelectorAll('.inspection details')].find(details=>details.querySelector(':scope > summary')?.textContent==='Source feature details');
  const metadataRecord=(type,event,mutationCount=0)=>{
   if(stopped)return;if(metadataRows.length>=100){metadataDropped++;return;}
   try{const root=metadataRoot(),target=event?.target,control=target?.closest?.('button,summary'),active=document.activeElement;
    metadataRows.push({type,time:performance.now(),rootId:root?id(metadataNodes,root,()=>++metadataNext):null,connected:root?.isConnected===true,nativeOpen:root?.open??null,body:!!root?.querySelector(':scope > nav[aria-label="Original metadata path"]'),selectedHeading:inspector.querySelector('.inspection > h2')?.textContent?.slice(0,128)??null,valueHeading:root?.querySelector(':scope > h4')?.textContent?.slice(0,80)??null,targetTag:target?.tagName??null,control:control&&root?.contains(control)?control.textContent.slice(0,48):null,trusted:event?.isTrusted??null,key:event?.key?.slice(0,24)??null,activeTag:active?.tagName??null,activeInMetadata:!!root?.contains(active),mutationCount});
   }catch(error){if(errors.length<4)errors.push(String(error.message).slice(0,160));}
  };
  const metadataEvent=event=>{const root=metadataRoot();if(root?.contains(event.target))metadataRecord(event.type,event);};
  for(const type of metadataEvents)inspector.addEventListener(type,metadataEvent,{capture:true,passive:true});
  const metadataObserver=new MutationObserver(records=>{const relevant=records.filter(record=>record.target.closest?.('.inspection'));if(relevant.length)metadataRecord('mutation',null,relevant.length);});
  metadataObserver.observe(inspector,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});metadataRecord('start');
  window[slot]={stop(){stopped=true;for(const [type,capture]of listeners)document.removeEventListener(type,record,capture);for(const type of metadataEvents)inspector.removeEventListener(type,metadataEvent,true);metadataObserver.disconnect();delete window[slot];return {schema:'biolens-transcript-chooser-passive-v1',diagnosticOnly:true,scope:'Exact current Inspector original-parts chooser; no application input or state mutation',cap:200,dropped,errors,nodeCount:nextNode,rows,metadata:{schema:'biolens-original-metadata-dom-observation-v1',scope:'Current Inspector metadata DOM/public headings only; no original arrays or React state',cap:100,dropped:metadataDropped,nodeCount:metadataNext,rows:metadataRows}};}};
 });
 let chooserFailure=null,chooserObservation=null;
 try{
 const expectedKey=transcriptSourceIdentity({...records[1],transcriptSource:{track:trackId,source:'SIMULATED',sourceVersion:'catalog-v1'}});
 // Reuse original canonical/visible-target assertions as causal readiness,
 // before reading a disclosure whose prior selected owner is intentionally retired.
 async function lastPartInspected(){await expect(inspector.locator('.inspection dl dd').nth(2)).toHaveText('613');await expect(inspector.locator('.inspection dl dd').nth(3)).toHaveText('614');await expect(inspector.locator('.inspection dl dd').nth(4)).toHaveText('+');expect(await field('transcriptId')).toBe('TX-B');expect(await field('sourceRecordKey')).toBe(expectedKey);expect(await field('exonOrdinal')).toBe('129');expect(await field('sourceSegment')).toBe(JSON.stringify({start:612,end:614},null,2));expect(await field('source')).toBe(JSON.stringify({source:'SIMULATED annotation',track:trackId,version:'release-B'},null,2));}
 count=await selections();await chooseLast(partChoice);await expect.poll(selections).toBe(count+1);await lastPartInspected();expect((await read()).state.view).toEqual(beforeSmall.state.view);expect(await camera()).toEqual(shortPose);
 // Re-resolve the CURRENT native select after inspection changed selected
 // state; no retired handler, synthetic change or saved-selection expectation.
 count=await selections();await chooseLast(inspection.getByRole('combobox',{name:/^Inspect original parts of .*TX-B.*\(129\)$/}),{ctrl:true});await expect.poll(selections).toBe(count+1);await lastPartInspected();await expect.poll(async()=>{const saved=await read();return {center:saved.state.view.center,span:saved.state.view.span};}).toEqual({center:613,span:24});
 const completed=await read();expect(completed.state.sequence).toBe(sequence);expect(completed.state.reference).toBe(original.reference);expect(completed.state.tracks).toEqual(original.tracks);expect(completed.state.annotations).toEqual(original.annotations);expect(completed.events.slice(before.events.length).filter(event=>event.type==='selection')).toHaveLength(6);expect(completed.events.slice(before.events.length).every(event=>['selection','view'].includes(event.type))).toBe(true);expect(errors).toEqual([]);expect(scientific).toEqual([]);
 await page.screenshot({path:testInfo.outputPath(`exon-omission-${layout}.png`)});
 }catch(error){chooserFailure=error;throw error;}
 finally{
  try{chooserObservation=await page.evaluate(()=>{const observer=window.__biolensTranscriptChooserObserver;if(!observer)throw new Error('Chooser observer missing before terminal attachment');return observer.stop();});}
  catch(error){chooserObservation={schema:'biolens-transcript-chooser-passive-v1',diagnosticOnly:true,observerError:String(error.message)};}
  await testInfo.attach('transcript-chooser-passive-events',{body:JSON.stringify({layout,...chooserObservation},null,2),contentType:'application/json'});
  if(!chooserFailure){expect(chooserObservation.observerError).toBeUndefined();expect(chooserObservation.dropped).toBe(0);expect(chooserObservation.errors).toEqual([]);const captures=chooserObservation.rows.filter(row=>row.phase===1),pointer=captures.filter(row=>row.type==='pointerdown').at(-1);expect(pointer).toMatchObject({trusted:true,ctrl:true});const change=captures.find(row=>row.eventId>pointer.eventId&&row.type==='change');expect(change).toMatchObject({trusted:true,nodeId:pointer.nodeId,value:'128'});}
 }
});
