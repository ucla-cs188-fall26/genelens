import {test,expect} from '@playwright/test';
import {inspectSequencePoint} from './helpers/visible-sequence-contact.js';

// Real saved annotations/API and production scene. Native keyboard selection
// exercises the HTML alternative; no injected picks, view/camera setters or
// scientific submissions. This is functional coverage, not latency/GPU proof.
for(const layout of ['studio','immersive'])test(`${layout}: dense annotation count exposes omitted pin with exact boundary and deliberate framing`,async({page},testInfo)=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBe(true);const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:`Dense annotations ${layout}`}});expect(created.ok()).toBe(true);let work=await created.json();
 const command=async(type,payload)=>{const id=crypto.randomUUID(),response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id,revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBe(true);const ack=await response.json();expect(ack.event).toMatchObject({id,type});work=ack.workspace;return id;};
 const sequence='ACGT'.repeat(30);await command('load',{genome:'custom',chrom:'dense-native',start:100,sequence,source:'SIMULATED',tracks:[]});
 const ids=[];for(let boundary=1;boundary<=51;boundary++)ids.push(await command('annotation',{kind:'pin',start:boundary,end:boundary,boundary,label:`Dense pin ${boundary}`,color:'#66dfb1'}));
 await command('view',{center:130,span:60,sceneLevel:'sequence',dockOpen:false,camera:null,reducedMotion:true});
 const original=structuredClone(work.state),errors=[],requests=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/'))requests.push({path:new URL(request.url()).pathname,body:request.postDataJSON()});});
 await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false,tracksOpen:false},immersive:{dockOpen:false,tracksOpen:false}}}));},{userId:user.id,id:work.id,layout});
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBe(true);return response.json();};
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');
 const labels=page.locator('.scene-annotation-label');await expect(labels.filter({hasText:/^Dense pin 51$/})).toHaveCount(0);
 const disclosure=page.locator('.scene-annotation-overflow'),summary=disclosure.locator(':scope > summary'),external=page.locator('.annotation-density-fallback');
 // Markers retain their fifty-record bound; captions obey the actual tier and
 // screen-space admission. All fifty-one original records remain inspectable.
 let settled=null,previous=null,stable=0;await expect.poll(async()=>{await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));const next=await page.evaluate(()=>{const canvas=document.querySelector('.scene canvas'),r=canvas.getBoundingClientRect();return {labels:[...document.querySelectorAll('.scene-annotation-label')].map(node=>({text:node.innerText,rect:node.getBoundingClientRect().toJSON()})),summary:document.querySelector('.scene-annotation-overflow > summary')?.innerText??null,external:document.querySelector('.annotation-density-fallback')?.innerText??null,canvas:r.toJSON()};});const key=JSON.stringify(next);stable=key===previous?stable+1:0;previous=key;settled=next;return stable;}).toBeGreaterThanOrEqual(3);
 const labelCount=settled.labels.length;expect(labelCount).toBeLessThanOrEqual(24);expect(labelCount).toBeLessThan(51);
 const countCopy=new RegExp(`51 locus annotations in view.*50 markers.*${labelCount} labels.*${51-labelCount} labels collapsed`);
 const pose=({position,quaternion,target})=>({position,quaternion,target}),before=pose(await inspectSequencePoint(canvas,[0,0,0]));
 if(settled.external){
  await expect(external).toContainText(countCopy);expect(await external.evaluate(node=>!!node.closest('.scene'))).toBe(false);await expect(disclosure).toHaveCount(0);
  await external.getByRole('button',{name:'Open all locus annotations',exact:true}).click();const manager=page.getByRole('region',{name:'Project annotations',exact:true});await expect(manager.locator('article')).toHaveCount(51);
  for(let index=0;index<51;index++){const row=manager.locator('article').filter({has:page.getByLabel(`Rename annotation ${ids[index]}`,{exact:true})});await expect(row.locator('button[title="Inspect annotation; Ctrl-click to frame"]')).toHaveText(`Dense pin ${index+1}`);}
  const omitted=manager.locator('article').filter({has:page.getByLabel(`Rename annotation ${ids[50]}`,{exact:true})});await omitted.locator('button[title="Inspect annotation; Ctrl-click to frame"]').click();
 }else{
  await expect(summary).toHaveText(countCopy);await summary.click();const picker=disclosure.getByRole('combobox',{name:'Inspect all locus annotations (51)',exact:true});await expect(picker).toBeVisible();await expect(picker.locator('option')).toHaveCount(52);
  for(let boundary=1;boundary<=51;boundary++)await expect(picker.locator(`option[value="${boundary-1}"]`)).toHaveText(`Dense pin ${boundary} · Boundary ${100+boundary}`);
  await picker.focus();await page.keyboard.press('End');
 }
 const card=page.getByRole('article',{name:'Anchored feature details',exact:true});await expect(card.locator('header strong')).toHaveText('Dense pin 51');await expect(card).toContainText('Boundary 51');
 expect(pose(await inspectSequencePoint(canvas,[0,0,0]))).toEqual(before);const ordinary=await read();expect(ordinary.state.view.center).toBe(130);expect(ordinary.state.view.span).toBe(60);expect(ordinary.state.sequence).toBe(sequence);expect(ordinary.state.annotations).toEqual(original.annotations);expect(await labels.count()).toBeLessThanOrEqual(24);
 // Native Ctrl+End did not emit a select change in the retained diagnostic.
 // Use the explicit named card action for the omitted record's exact source.
 const framedAck=page.waitForResponse(response=>{if(response.request().method()!=='POST'||new URL(response.url()).pathname!==`/api/workspaces/${work.id}/events`)return false;const body=response.request().postDataJSON();return body.type==='view'&&body.payload.center===151&&body.payload.span===24;});
 await card.getByRole('button',{name:'Focus',exact:true}).click();const response=await framedAck;expect(response.ok()).toBe(true);expect(await response.finished()).toBeNull();const ack=await response.json();expect(ack.event).toMatchObject({type:'view',userId:user.id,payload:{center:151,span:24}});
 await expect.poll(async()=>{const saved=await read();return {center:saved.state.view.center,span:saved.state.view.span};}).toEqual({center:151,span:24});
 await expect(card.locator('header strong')).toHaveText('Dense pin 51');await card.getByRole('button',{name:'All source fields',exact:true}).click();
 const inspection=page.getByLabel('Saved annotation inspection',{exact:true});await expect(inspection).toBeVisible();await expect(inspection.getByRole('heading',{name:'Dense pin 51',exact:true})).toBeVisible();await expect(inspection).toContainText('Working construct (project-local)');
 // The caption budget may collapse any particular pin. Choose exactly the
 // first actually visible non-current admitted label, then bind its text to the immutable
 // fixture. Do not search for another target if this native click fails.
 const visibleLabel=page.locator('.scene-annotation-label:visible').filter({hasNotText:/^Dense pin 51$/}).first();await expect(visibleLabel).toBeVisible();
 const labelText=(await visibleLabel.innerText()).trim(),match=/^Dense pin ([1-9]|[1-4][0-9]|5[01])$/.exec(labelText);expect(match,'Visible label must name an original fixture pin').toBeTruthy();
 const boundary=Number(match[1]),canonicalId=ids[boundary-1],absoluteBoundary=100+boundary;
 const canonical=original.annotations.find(annotation=>annotation.id===canonicalId);expect(canonical).toBeTruthy();expect(canonicalId).not.toBe(ids[50]);expect(canonical.label).toBe(labelText);expect(canonical.boundary??canonical.start).toBe(boundary);
 const ctrlAck=page.waitForResponse(response=>{if(response.request().method()!=='POST'||new URL(response.url()).pathname!==`/api/workspaces/${work.id}/events`)return false;const body=response.request().postDataJSON();return body.type==='view'&&body.payload.center===absoluteBoundary&&body.payload.span===24;});
 await visibleLabel.click({modifiers:['Control']});const ctrlResponse=await ctrlAck;expect(ctrlResponse.ok()).toBe(true);expect(await ctrlResponse.finished()).toBeNull();expect((await ctrlResponse.json()).event).toMatchObject({type:'view',userId:user.id,payload:{center:absoluteBoundary,span:24}});await expect(card.locator('header strong')).toHaveText(labelText);
 await expect.poll(async()=>{const saved=await read();return {center:saved.state.view.center,span:saved.state.view.span};}).toEqual({center:absoluteBoundary,span:24});
 await card.getByRole('button',{name:'All source fields',exact:true}).click();await expect(inspection).toBeVisible();await expect(inspection.getByRole('heading',{name:labelText,exact:true})).toBeVisible();
 await expect(inspection).toContainText('Working construct (project-local)');
 const sourceField=name=>inspection.locator('dt').filter({hasText:new RegExp(`^${name}$`)}).locator('xpath=following-sibling::dd[1]');
 await expect(sourceField('Assembly')).toHaveText('custom');await expect(sourceField('Chromosome')).toHaveText('dense-native');await expect(sourceField('Boundary')).toHaveText(new RegExp(`^${boundary} · `));await expect(sourceField('Displayed source origin')).toHaveText('100 (not a reference mapping)');
 const final=await read();expect(final.state.genome).toBe('custom');expect(final.state.chrom).toBe('dense-native');expect(final.state.start).toBe(100);expect(final.state.sequence).toBe(sequence);expect(final.state.tracks).toEqual(original.tracks);expect(final.state.annotations).toEqual(original.annotations);expect(final.events.filter(event=>event.type==='annotation').map(event=>event.id)).toEqual(ids);expect(final.events.filter(event=>['edit','removeAnnotation','updateAnnotation'].includes(event.type))).toEqual([]);
 for(const request of requests){expect(request.path).toBe(`/api/workspaces/${work.id}/events`);expect(['view','selection']).toContain(request.body.type);}expect(errors).toEqual([]);
 await testInfo.attach('dense-annotation-native-inspection',{body:JSON.stringify({layout,annotationIds:ids,source:{genome:'custom',chrom:'dense-native',start:100},omittedBoundary:151,ctrlTarget:{label:labelText,canonicalId,boundary:absoluteBoundary},originalView:{center:130,span:60},ordinaryView:ordinary.state.view,finalView:final.state.view,requests,errors},null,2),contentType:'application/json'});
});
