import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

async function fixture(page,layout,historyScenario=false){
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:`Note draft ${layout}`}})).json();
 async function command(type,payload){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
 await command('load',{genome:'custom',chrom:'note-draft',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED',tracks:[]});
 await command('annotation',{kind:'pin',boundary:20,start:20,end:20,label:'Original note',color:'#66dfb1'});
 const annotationId=work.state.annotations[0].id;
 let historicalRevision=null;
 if(historyScenario){await command('updateAnnotation',{id:annotationId,label:'Historical B'});historicalRevision=work.revision;await command('updateAnnotation',{id:annotationId,label:'Live C'});}
 await command('view',{center:60,span:100,sceneLevel:'sequence',dockOpen:false,camera:null});
 const identity={workspaceId:work.id,userId:user.id,annotationId},key=`biolens:annotation-draft:${encodeURIComponent(user.id)}:${encodeURIComponent(work.id)}:${annotationId}`,errors=[];
 if(historyScenario){const raw=JSON.stringify({schema:'biolens-note-draft/1',identity,text:'Historical B',baselineLabel:'Original note'});await page.addInitScript(({key,raw})=>localStorage.setItem(key,raw),{key,raw});}
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));const key=`biolens:layout:${user}`;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
 const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();
 const journal=()=>page.evaluate(key=>{const raw=localStorage.getItem(key);return raw===null?null:JSON.parse(raw);},key);
 async function reopen(){await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await invokeWorkspaceCommand(page,'Manage annotations');const manager=page.getByRole('dialog',{name:'Project annotations',exact:true}).getByRole('region',{name:'Project annotations',exact:true});await expect(manager.locator('article')).toHaveCount(1);await manager.locator('article').getByRole('button',{name:'Edit details',exact:true}).click();const row=manager.locator('article').filter({has:page.getByLabel(`Rename annotation ${annotationId}`,{exact:true})});await expect(row).toHaveCount(1);await row.getByRole('button',{name:'Edit annotation text',exact:true}).click();await expect(page.getByRole('textbox',{name:'Edit anchored annotation text',exact:true})).toBeVisible();}
 await page.goto('/');await reopen();
 return {work,annotationId,identity,key,errors,read,journal,reopen,historicalRevision,editor:page.getByRole('textbox',{name:'Edit anchored annotation text',exact:true})};
}

// Only the response to A is delayed. Its request is forwarded to the real server
// first, so all acknowledged events, revisions, undo and reload data stay real.
async function newerDraftBehindAcknowledgment(page,context){
 let release;const gate=new Promise(resolve=>release=resolve),submitted=[];let committedA=false;
 await page.route(`**/api/workspaces/${context.work.id}/events`,async route=>{
  const request=route.request().postDataJSON();
  if(request.type==='updateAnnotation'&&request.payload.id===context.annotationId){
   submitted.push(request);
   if(request.payload.label==='Saved A'){
    const response=await route.fetch();expect(response.ok(),await response.text()).toBeTruthy();committedA=true;await gate;await route.fulfill({response});return;
   }
  }
  await route.continue();
 });
 try{
  await context.editor.fill('Saved A');await context.editor.press('Tab');await expect.poll(()=>committedA).toBe(true);
  const acceptedOnServer=await context.read();expect(acceptedOnServer.state.annotations.find(a=>a.id===context.annotationId).label).toBe('Saved A');
  await context.editor.fill('Newer B');expect(await context.journal()).toEqual({schema:'biolens-note-draft/1',identity:context.identity,text:'Newer B',baselineLabel:'Original note'});
 }finally{release();}
 await expect.poll(async()=>(await context.journal())?.baselineLabel).toBe('Saved A');
 expect(submitted.filter(request=>request.payload.label==='Newer B')).toHaveLength(0);
 return {submitted};
}

for(const layout of ['studio','immersive'])test(`${layout}: newer note draft survives an older acknowledgment and reload before its debounce`,async({page})=>{
 const context=await fixture(page,layout),{submitted}=await newerDraftBehindAcknowledgment(page,context);
 await page.reload();
 // The recovered editor is not mounted until reopen(). Check the durable A
 // baseline here; its normal750ms autosave may legitimately save B afterwards.
 await expect(page.locator('.anchored-note-editor')).toHaveCount(0);
 const beforeB=await context.read();expect(beforeB.state.annotations.find(a=>a.id===context.annotationId).label).toBe('Saved A');
 expect(await context.journal()).toEqual({schema:'biolens-note-draft/1',identity:context.identity,text:'Newer B',baselineLabel:'Saved A'});
 await context.reopen();await expect(context.editor).toHaveValue('Newer B');
 await context.editor.press('Tab');
 await expect.poll(async()=>(await context.read()).state.annotations.find(a=>a.id===context.annotationId).label).toBe('Newer B');
 await expect.poll(context.journal).toBeNull();
 await page.reload();await context.reopen();await expect(context.editor).toHaveValue('Newer B');await page.getByRole('button',{name:'Close annotation editor',exact:true}).click();
 const final=await context.read(),updates=final.events.filter(event=>event.type==='updateAnnotation'&&event.payload.id===context.annotationId);
 expect(updates.map(event=>event.payload.label)).toEqual(['Saved A','Newer B']);expect(submitted.map(request=>request.payload.label)).toEqual(['Saved A','Newer B']);expect(final.state.sequence).toBe(context.work.state.sequence);expect(context.errors).toEqual([]);
});

for(const layout of ['studio','immersive'])test(`${layout}: recovered note draft requires review after a newer saved baseline`,async({page})=>{
 const context=await fixture(page,layout),{submitted}=await newerDraftBehindAcknowledgment(page,context);
 const before=await context.read(),response=await page.request.post(`/api/workspaces/${context.work.id}/events`,{data:{id:crypto.randomUUID(),revision:before.revision,type:'updateAnnotation',payload:{id:context.annotationId,label:'Remote C'}}});expect(response.ok(),await response.text()).toBeTruthy();
 await page.reload();await context.reopen();await expect(context.editor).toHaveValue('Newer B');
 const note=page.locator('.anchored-note-editor');await expect(note.getByRole('status')).toContainText('Annotation changed remotely');await expect(note.getByRole('textbox',{name:'Current saved annotation text',exact:true})).toHaveValue('Remote C');
 expect(await context.journal()).toEqual({schema:'biolens-note-draft/1',identity:context.identity,text:'Newer B',baselineLabel:'Saved A'});
 const baseline=await context.read();await context.editor.focus();await context.editor.press('Tab');expect((await context.read()).events).toEqual(baseline.events);expect(submitted.filter(request=>request.payload.label==='Newer B')).toHaveLength(0);
 await note.getByRole('button',{name:'Apply reviewed annotation draft',exact:true}).click();
 await expect.poll(async()=>(await context.read()).state.annotations.find(a=>a.id===context.annotationId).label).toBe('Newer B');await expect.poll(context.journal).toBeNull();
 const final=await context.read();expect(final.events.length-baseline.events.length).toBe(1);expect(final.events.filter(event=>event.type==='updateAnnotation'&&event.payload.id===context.annotationId).map(event=>event.payload.label)).toEqual(['Saved A','Remote C','Newer B']);expect(submitted.filter(request=>request.payload.label==='Newer B')).toHaveLength(1);expect(final.state.sequence).toBe(context.work.state.sequence);expect(context.errors).toEqual([]);
});

for(const layout of ['studio','immersive'])test(`${layout}: historical note equality cannot acknowledge a current recovery draft`,async({page})=>{
 const context=await fixture(page,layout,true),raw=await page.evaluate(key=>localStorage.getItem(key),context.key),submitted=[];
 await page.route(`**/api/workspaces/${context.work.id}/events`,async route=>{const request=route.request().postDataJSON();if(request.type==='updateAnnotation')submitted.push(request);await route.continue();});
 const note=page.locator('.anchored-note-editor');await expect(context.editor).toHaveValue('Historical B');await expect(note.getByRole('status')).toContainText('Annotation changed remotely');
 await invokeWorkspaceCommand(page,'History & replay');
 const slider=page.getByRole('slider',{name:'History revision',exact:true}).first();await slider.focus();
 // Move to the already-loaded custom construct before its note existed. This
 // unmounts the note editor through normal replay, without selecting revision0
 // and initiating unrelated reference-assembly discovery.
 const startingRevision=Number(await slider.inputValue());for(let revision=startingRevision;revision>1;revision--)await slider.press('ArrowLeft');
 await expect(context.editor).toBeHidden();expect(await page.evaluate(key=>localStorage.getItem(key),context.key)).toBe(raw);
 for(let revision=1;revision<context.historicalRevision;revision++)await slider.press('ArrowRight');
 await expect(context.editor).toBeVisible();await expect(context.editor).toBeEnabled();await expect(context.editor).toHaveJSProperty('readOnly',true);await expect(context.editor).toHaveValue('Historical B');await context.editor.focus();await context.editor.press('End');await context.editor.press('x');await expect(context.editor).toHaveValue('Historical B');await context.editor.press('Backspace');await expect(context.editor).toHaveValue('Historical B');expect(await page.evaluate(key=>localStorage.getItem(key),context.key)).toBe(raw);
 await expect(note.getByRole('status')).toContainText('Local draft retained during read-only inspection');expect(await page.evaluate(key=>localStorage.getItem(key),context.key)).toBe(raw);
 await page.getByRole('region',{name:'Historical playback',exact:true}).getByRole('button',{name:'Return to live',exact:true}).click();
 await expect(context.editor).toBeEnabled();await expect(context.editor).toHaveValue('Historical B');await expect(note.getByRole('status')).toContainText('Annotation changed remotely');await expect(note.getByRole('textbox',{name:'Current saved annotation text',exact:true})).toHaveValue('Live C');
 await context.editor.focus();await context.editor.press('Tab');expect(await page.evaluate(key=>localStorage.getItem(key),context.key)).toBe(raw);expect(submitted).toEqual([]);
 const final=await context.read();expect(final.state.annotations.find(annotation=>annotation.id===context.annotationId).label).toBe('Live C');expect(final.state.sequence).toBe(context.work.state.sequence);expect(context.errors).toEqual([]);
});
