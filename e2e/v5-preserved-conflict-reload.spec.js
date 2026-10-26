import {test,expect} from '@playwright/test';
import {createHash} from 'node:crypto';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {inspectOriginalRecoveryControls} from './helpers/recovery-center.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])for(const resolution of ['apply-reviewed','keep-current'])test(`${layout} ${resolution}: lost original response retains exact metadata across page reload until canonical proof`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED unknown conflict original'}}));
 const event=async(type,payload,revision=work.revision)=>page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision,type,payload}});
 work=(await json(await event('load',{genome:'custom',chrom:'SIMULATED-unknown-conflict',start:1000,sequence:'AACCGGTTAACC',source:'SIMULATED',tracks:[]}))).workspace;
 const parent=work.revision;work=(await json(await event('edit',{start:1,end:3,sequence:'CC'}))).workspace;
 const rejected=await event('edit',{start:1,end:3,sequence:'TT'},parent);expect(rejected.status()).toBe(409);const stale=await rejected.json(),conflict=stale.conflict;work=stale.workspace;expect(conflict.status).toBe('open');
 const before=work.state.sequence,read=()=>page.request.get(`/api/workspaces/${work.id}`).then(json),writes=[],errors=[],receipt={blockedSockets:0,serverCommitted:false,responseAborted:false,overflow:false};
 page.on('pageerror',error=>{if(errors.length<16)errors.push(error.message);else receipt.overflow=true;});
 page.on('request',request=>{if(request.method()!=='POST')return;const path=new URL(request.url()).pathname;if(!path.startsWith(`/api/workspaces/${work.id}/`))return;if(writes.length>=32||(request.postData()||'').length>4096){receipt.overflow=true;return;}writes.push({path,body:request.postDataJSON()});});
 // Block only the independent browser socket channel. HTTP setup, original
 // resolution and explicit workspace GET all use the real durable server.
 await page.routeWebSocket('**/*',socket=>{receipt.blockedSockets++;socket.onMessage(()=>{});});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 const path=`/api/workspaces/${work.id}/conflicts/${conflict.id}/resolve`,pattern='**'+path;
 await page.route(pattern,async route=>{const response=await route.fetch();expect(response.ok(),await response.text()).toBeTruthy();const result=await response.json();receipt.serverCommitted=true;receipt.serverRevision=result.workspace.revision;await route.abort('failed');receipt.responseAborted=true;});
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect.poll(()=>receipt.blockedSockets).toBeGreaterThan(0);
  await invokeWorkspaceCommand(page,'Advanced range editor');const editor=page.locator('.editor-panel');await editor.getByLabel('Edit start',{exact:true}).fill('2');await editor.getByLabel('Edit end',{exact:true}).fill('5');await editor.getByLabel('Edit end',{exact:true}).press('Enter');await editor.getByRole('button',{name:'Close advanced editor',exact:true}).click();
  await invokeWorkspaceCommand(page,'Recovery & conflicts','outcome unknown');const dialog=page.getByRole('dialog',{name:'Recovery & conflicts',exact:true}),row=dialog.locator('article').filter({has:page.locator('pre').filter({hasText:'"TT"'})});await inspectOriginalRecoveryControls(dialog);await expect(row).toHaveCount(1);await expect(row).toContainText('Current selected project interval: [2, 5).');const head=await read(),beforeIssue=writes.length;
  const summary=dialog.getByRole('region',{name:'Recovery summary',exact:true});await expect(summary).toContainText('Queued originals: 0.');await expect(summary).toContainText('Outcome-unknown preparation references: 0.');await expect(summary).toContainText('Open server conflicts: 1.');
  if(resolution==='apply-reviewed'){await row.getByRole('button',{name:'Apply proposal to selected interval',exact:true}).click();await expect(row.getByRole('region',{name:'Review preserved conflict application',exact:true})).toBeVisible();expect(writes).toHaveLength(beforeIssue);await row.getByRole('button',{name:'Confirm reviewed application',exact:true}).click();}
  else await row.getByRole('button',{name:'Keep current DNA',exact:true}).click();
  await expect.poll(()=>receipt.serverCommitted&&receipt.responseAborted).toBe(true);await expect(row).toContainText('original resolution outcome is unconfirmed');
  const exact={revision:head.revision,resolution,payload:{start:2,end:5,sequence:'TT'}};expect(writes.filter(item=>item.path===path)).toEqual([{path,body:exact}]);
  const expected=resolution==='apply-reviewed'?before.slice(0,2)+'TT'+before.slice(5):before,committed=await read();expect(committed.state.sequence).toBe(expected);expect(committed.conflicts.find(item=>item.id===conflict.id).status).toBe('resolved');
  await expect(row.getByRole('button',{name:'Apply proposal to selected interval',exact:true})).toBeDisabled();await expect(row.getByRole('button',{name:'Keep current DNA',exact:true})).toBeDisabled();
  const storageKey='biolens:tool-draft:v2:'+JSON.stringify([user.id,JSON.stringify([user.id,work.id]),'conflict-resolution-preparation','input']);
  const readOriginal=()=>page.evaluate(key=>localStorage.getItem(key),storageKey);
  const originalText=await readOriginal();expect(typeof originalText).toBe('string');expect(originalText.length).toBeLessThanOrEqual(262144);
  const retained=JSON.parse(originalText);expect(retained.version).toBe(2);expect(retained.value.identity).toEqual({workspaceId:work.id,userId:user.id});expect(retained.value.originals).toHaveLength(1);
  expect(retained.value.originals[0]).toMatchObject({conflictId:conflict.id,parentRevision:conflict.parentRevision,requestRevision:head.revision,resolution,start:2,end:5,insertedLength:2});
  expect(retained.value.originals[0].payloadDigest).toBe(createHash('sha256').update(JSON.stringify([2,5,'TT'])).digest('hex'));expect(retained.value.originals[0].conflictDigest).toMatch(/^[a-f0-9]{64}$/);
  expect(Object.keys(retained.value.originals[0]).sort()).toEqual(['conflictDigest','conflictId','end','insertedLength','parentRevision','payloadDigest','requestRevision','resolution','start'].sort());
  // A real reload reads the real committed server document. Its exact resolution
  // receipt is legitimate acknowledgment; the test must not mock that document
  // back to an open conflict merely to manufacture an unknown row after reload.
  await page.reload();await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  expect(await readOriginal()).toBe(originalText);expect(writes.filter(item=>item.path===path)).toEqual([{path,body:exact}]);
  const proof=await read(),resolved=proof.conflicts.find(item=>item.id===conflict.id),ack=resolved.resolutionReceipt;
  expect(resolved).toMatchObject({status:'resolved',resolution,resolvedBy:user.id});expect(ack).toMatchObject({schema:1,actor:user.id,requestRevision:head.revision,resolution});
  const resolutionEvents=proof.events.filter(item=>item.id===ack.resolutionEventId);expect(resolutionEvents).toHaveLength(1);const resolutionEvent=resolutionEvents[0];
  expect(resolutionEvent).toMatchObject({type:'conflictResolution',userId:user.id,revision:head.revision+(resolution==='apply-reviewed'?2:1),payload:{id:conflict.id,resolution,parentRevision:conflict.parentRevision}});expect(proof.events[resolutionEvent.revision-1]).toEqual(resolutionEvent);
  if(resolution==='apply-reviewed'){const edits=proof.events.filter(item=>item.id===ack.editEventId);expect(edits).toHaveLength(1);expect(edits[0]).toMatchObject({type:'edit',userId:user.id,revision:head.revision+1,payload:{...exact.payload,conflictId:conflict.id}});expect(proof.events[edits[0].revision-1]).toEqual(edits[0]);}else expect(ack.editEventId).toBeNull();
  await invokeWorkspaceCommand(page,'Recovery & conflicts','outcome unknown');await expect(dialog).toBeVisible();await inspectOriginalRecoveryControls(dialog);await expect(row).toHaveCount(0);
  await expect.poll(async()=>JSON.parse(await readOriginal()).value.originals).toEqual([]);await expect(dialog.getByRole('region',{name:'Original conflict resolution references',exact:true})).toHaveCount(0);
  expect(writes.filter(item=>item.path===path)).toEqual([{path,body:exact}]);expect(writes.filter(item=>item.path.endsWith('/events')&&item.body.type==='edit')).toEqual([]);
  expect(writes).toHaveLength(beforeIssue+1);const final=await read();expect(final.state.sequence).toBe(expected);expect(final.events.filter(item=>item.type==='conflictResolution'&&item.payload.id===conflict.id)).toHaveLength(1);expect(final.events.filter(item=>item.type==='edit'&&item.payload.conflictId===conflict.id)).toHaveLength(resolution==='apply-reviewed'?1:0);expect(errors).toEqual([]);expect(receipt.overflow).toBe(false);
 }finally{await page.unroute(pattern);await testInfo.attach('bounded-real-reload-conflict-observations',{body:JSON.stringify({layout,resolution,conflictId:conflict.id,receipt,writes,errors}),contentType:'application/json'});}
});

