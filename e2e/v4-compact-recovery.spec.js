import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {decodeEditorDraftSync} from '../shared/editor-draft-codec.js';

async function fixture(page,layout,{second=false,sequence='ACGT'.repeat(24)}={}){
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
  async function create(name,sequence){let work=await(await page.request.post('/api/workspaces',{data:{name}})).json();for(const [type,payload]of[['load',{genome:'custom',chrom:'compact',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:48,span:72,sceneLevel:'sequence',dockOpen:true}]]){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok()).toBeTruthy();work=(await response.json()).workspace;}return work;}
  const a=await create('Compact A',sequence),b=second?await create('Compact B','TGCA'.repeat(24)):null;
  await page.addInitScript(({userId,workspaceId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');const resume='biolens:resume:'+userId;if(!localStorage.getItem(resume))localStorage.setItem(resume,JSON.stringify({workspaceId}));const key='biolens:layout:'+userId;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{userId:user.id,workspaceId:a.id,layout});
  const errors=[],scientific=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/optimize\/|\/research\/(rare|tissue|nanopore)$|\/train$|\/generate$|\/alphafold\/(jobs|similarity)$/.test(new URL(request.url()).pathname))scientific.push(request.url());});
  const key=id=>`biolens:draft:${id}:custom:compact:0:+`,read=async id=>(await page.request.get(`/api/workspaces/${id}`)).json();
  const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  return {a,b,key,read,editor,errors,scientific,open:async()=>{await page.goto('/');await expect(editor).toHaveValue(a.state.sequence);}};
}
async function replaceFirst(editor,base){await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press(base);}
async function downloadedText(page,button){const pending=page.waitForEvent('download');await button.click();return readFile(await(await pending).path(),'utf8');}
async function choose(page,id){const control=page.getByRole('combobox',{name:'Select workspace',exact:true});if(!await control.isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();await control.selectOption(id);await expect(control).toHaveValue(id);}
function clean(f){expect(f.errors).toEqual([]);expect(f.scientific).toEqual([]);}

for(const layout of ['Studio','Immersive']){
  test(`${layout}: coalesced own acknowledgment and collaborator edit converge textarea and automatic result to accepted DNA`,async({page,browser},testInfo)=>{
    const original='GAATTC'+'C'.repeat(90),f=await fixture(page,layout,{sequence:original});
    const invite=await(await page.request.post(`/api/workspaces/${f.a.id}/invite`,{data:{role:'editor'}})).json();
    const peer=await browser.newContext(),auth=await(await peer.request.post('/api/auth/guest',{data:{}})).json();
    expect((await peer.request.post('/api/join',{data:{invite:invite.invite}})).ok()).toBeTruthy();
    // Deliberately disconnected live channel: no connectToServer means neither
    // O nor C can arrive via socket before the coalesced HTTP acknowledgment.
    // Otherwise a fast O broadcast could clear the draft and mask this regression.
    let blockedSockets=0;await page.routeWebSocket('**/*',socket=>{blockedSockets++;socket.onMessage(()=>{});});
    await page.addInitScript(()=>localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false})));
    let release;const gate=new Promise(resolve=>release=resolve),attempts=[],timeline=[];
    const finalDNA='GAATTC'+'C'.repeat(89)+'T';let accepted;
    await page.route(`**/api/workspaces/${f.a.id}/events`,async route=>{
      const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();attempts.push(body);await gate;
      const response=await route.fetch({postData:JSON.stringify({...body,compact:false})});expect(response.ok()).toBeTruthy();const own=await response.json();
      const current=await f.read(f.a.id),otherId=crypto.randomUUID();
      const other=await peer.request.post(`/api/workspaces/${f.a.id}/events`,{data:{id:otherId,revision:current.revision,type:'edit',payload:{start:0,end:original.length,sequence:finalDNA}}});expect(other.ok()).toBeTruthy();
      accepted=await f.read(f.a.id);timeline.push({phase:'accepted-coalesced-response',ownId:own.event.id,otherId,revision:accepted.revision,sequence:accepted.state.sequence});
      // Both edits really reached the server. Deliver the earlier own event with
      // the later accepted workspace, modeling a coalesced snapshot acknowledgment.
      await route.fulfill({json:{workspace:accepted,event:own.event}});
    });
    const panel=page.getByRole('region',{name:'Automatic local analysis'});
    try{
      await f.open();await expect.poll(()=>blockedSockets).toBeGreaterThan(0);await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();await expect(panel.getByText(/Motifs · 1 sites/)).toBeVisible();
      await replaceFirst(f.editor,'C');await expect.poll(()=>attempts.length).toBe(1);await expect(panel.getByText(/Motifs · 0 sites/)).toBeVisible();
      const retained=decodeEditorDraftSync(await page.evaluate(key=>localStorage.getItem(key),f.key(f.a.id)));expect(retained.status).toBe('ready');expect(retained.draft.journal.operations.map(operation=>operation.id)).toEqual([attempts[0].id]);release();
      await expect.poll(()=>accepted?.state.sequence).toBe(finalDNA);await expect.poll(()=>page.evaluate(key=>localStorage.getItem(key),f.key(f.a.id))).toBeNull();
      await expect(f.editor).toHaveValue(finalDNA);await expect(panel.getByText(/Intended local draft/)).toHaveCount(0);await expect(panel.getByText(/Motifs · 1 sites/)).toBeVisible();
      const saved=await f.read(f.a.id),edits=saved.events.filter(event=>event.type==='edit');expect(edits).toHaveLength(2);expect(edits[0].id).toBe(attempts[0].id);expect(edits[1].userId).toBe(auth.user.id);expect(edits[1].payload.sequence).toBe(finalDNA);expect(saved.state.sequence).toBe(finalDNA);expect(attempts).toHaveLength(1);clean(f);
    }finally{try{await testInfo.attach('coalesced-acknowledgment',{contentType:'application/json',body:JSON.stringify({timeline,attempts,accepted,blockedSockets,scope:'Live channel disconnected; real saved edits delivered through coalesced HTTP snapshot.'})});}finally{release();await peer.close();}}
  });
  test(`${layout}: first successful acknowledgment preserves a newer pending draft journal and automatic motif result`,async({page},testInfo)=>{
    const original='GAATTC'+'C'.repeat(90),f=await fixture(page,layout,{sequence:original}),attempts=[],timeline=[];
    await page.addInitScript(()=>localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false})));
    let releaseFirst,releaseSecond;const first=new Promise(resolve=>releaseFirst=resolve),second=new Promise(resolve=>releaseSecond=resolve);
    await page.route(`**/api/workspaces/${f.a.id}/events`,async route=>{
      const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();
      attempts.push(body);timeline.push({phase:'request',id:body.id,time:Date.now()});
      await(attempts.length===1?first:second);await route.continue();
    });
    const retained=async()=>decodeEditorDraftSync(await page.evaluate(key=>localStorage.getItem(key),f.key(f.a.id)));
    const panel=page.getByRole('region',{name:'Automatic local analysis'});
    try{
      await f.open();await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();
      await expect(panel.getByText(/Motifs · 1 sites/)).toBeVisible();
      await replaceFirst(f.editor,'C');await expect.poll(()=>attempts.length).toBe(1);
      await expect(panel.getByText(/Motifs · 0 sites/)).toBeVisible();
      await replaceFirst(f.editor,'G');await expect(f.editor).toHaveValue(original);
      await expect(panel.getByText(/Motifs · 1 sites/)).toBeVisible();
      const before=await retained();expect(before.status).toBe('ready');expect(before.draft.sequence).toBe(original);expect(before.draft.journal.operations).toHaveLength(2);
      const ids=before.draft.journal.operations.map(operation=>operation.id);expect(ids[0]).toBe(attempts[0].id);
      timeline.push({phase:'release-first',time:Date.now()});releaseFirst();
      // Request two is dispatched only after request one's acknowledgment has
      // resolved through the real document queue. Keep two held at this boundary.
      await expect.poll(()=>attempts.length).toBe(2);expect(attempts[1].id).toBe(ids[1]);
      const saved=await f.read(f.a.id);expect(saved.state.sequence).toBe('C'+original.slice(1));expect(saved.events.filter(event=>event.type==='edit').map(event=>event.id)).toEqual([ids[0]]);
      await expect(f.editor).toHaveValue(original);await expect(panel.getByText(/Intended local draft/)).toBeVisible();await expect(panel.getByText(/Motifs · 1 sites/)).toBeVisible();
      const pending=await retained();expect(pending.status).toBe('ready');expect(pending.draft.sequence).toBe(original);expect(pending.draft.journal.operations.map(operation=>operation.id)).toContain(ids[1]);
      timeline.push({phase:'first-ack-newer-draft-verified',journalIds:pending.draft.journal.operations.map(operation=>operation.id),time:Date.now()});releaseSecond();
      await expect.poll(async()=>(await f.read(f.a.id)).events.filter(event=>event.type==='edit').length).toBe(2);
      const final=await f.read(f.a.id);expect(final.state.sequence).toBe(original);expect(final.events.filter(event=>event.type==='edit').map(event=>event.id)).toEqual(ids);
      await expect.poll(()=>page.evaluate(key=>localStorage.getItem(key),f.key(f.a.id))).toBeNull();await expect(panel.getByText(/Intended local draft/)).toHaveCount(0);await expect(panel.getByText(/Motifs · 1 sites/)).toBeVisible();clean(f);
    }finally{try{await testInfo.attach('atomic-ack-draft-boundaries',{contentType:'application/json',body:JSON.stringify({timeline,attempts,server:await f.read(f.a.id)})});}finally{releaseFirst();releaseSecond();}}
  });
  test(`${layout}: compact failed draft reconstructs exact DNA and retries the same operation after reload`,async({page},testInfo)=>{
    const f=await fixture(page,layout),attempts=[],timeline=[];
    // Restored drafts may automatically retry. Keep this controlled outage active
    // until actual trusted Retry intent, rather than releasing before click.
    await page.addInitScript(()=>{window.__compactRetryClicks=[];document.addEventListener('click',event=>{if(event.isTrusted&&event.target.closest('button')?.textContent==='Retry sync')window.__compactRetryClicks.push(Date.now());},true);});
    await page.route(`**/api/workspaces/${f.a.id}/events`,async route=>{const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();attempts.push(body);const clicks=await page.evaluate(()=>window.__compactRetryClicks);timeline.push({time:Date.now(),id:body.id,clicks:[...clicks],accepted:clicks.length>0});if(!clicks.length)return route.fulfill({status:503,json:{error:'Controlled write outage'}});return route.continue();});
    try{
    await f.open();await replaceFirst(f.editor,'T');const expected='T'+f.a.state.sequence.slice(1);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();
    const raw=await page.evaluate(key=>localStorage.getItem(key),f.key(f.a.id)),compact=JSON.parse(raw),decoded=decodeEditorDraftSync(raw);expect(compact.schema).toBe('biolens-editor-draft/2');expect(compact).not.toHaveProperty('sequence');expect(compact.journal.operations).toHaveLength(1);expect(compact.journal.operations[0]).not.toHaveProperty('expectedSequence');expect(compact.journal.operations[0]).not.toHaveProperty('nextSequence');expect(decoded.status).toBe('ready');expect(decoded.draft.sequence).toBe(expected);expect(decoded.draft.journal.operations[0].id).toBe(attempts[0].id);
    await page.reload();await expect(f.editor).toHaveValue(expected);expect((await f.read(f.a.id)).state.sequence).toBe(f.a.state.sequence);await page.getByRole('button',{name:'Retry sync',exact:true}).click();await expect.poll(async()=>(await f.read(f.a.id)).state.sequence).toBe(expected);const edits=(await f.read(f.a.id)).events.filter(event=>event.type==='edit');expect(edits).toHaveLength(1);expect(new Set(attempts.map(item=>item.id))).toEqual(new Set([edits[0].id]));const clicks=await page.evaluate(()=>window.__compactRetryClicks);expect(clicks).toHaveLength(1);expect(timeline.some(item=>item.accepted)).toBeTruthy();expect(timeline.filter(item=>item.accepted).every(item=>item.clicks.length===1&&item.time>=clicks[0])).toBeTruthy();await expect.poll(()=>page.evaluate(key=>localStorage.getItem(key),f.key(f.a.id))).toBeNull();clean(f);
    }finally{await testInfo.attach('retry-chronology',{contentType:'application/json',body:JSON.stringify({timeline,attempts,server:await f.read(f.a.id),storage:await page.evaluate(key=>localStorage.getItem(key),f.key(f.a.id)).catch(()=>null)})});}
  });
  test(`${layout}: corrupt recovery remains verbatim exportable and blocks edits until explicit discard`,async({page})=>{
    const f=await fixture(page,layout),raw='{"schema":"biolens-editor-draft/2","integrity":{"algorithm":"SHA-256","digest":"invalid"},"privateDraft":"retain verbatim"}';
    await page.addInitScript(({key,raw})=>{if(!localStorage.getItem(key))localStorage.setItem(key,raw);},{key:f.key(f.a.id),raw});await f.open();await expect(f.editor).toHaveAttribute('readonly','');
    const warning=page.locator('.studio-bottom-dock .editor-recovery-warning');await expect(warning).toContainText('editing is blocked');await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout==='Studio'?'Immersive':'Studio',exact:true}).click();await page.reload();expect(await page.evaluate(key=>localStorage.getItem(key),f.key(f.a.id))).toBe(raw);expect(await downloadedText(page,warning.getByRole('button',{name:'Export original recovery text',exact:true}))).toBe(raw);expect((await f.read(f.a.id)).events.filter(event=>event.type==='edit')).toEqual([]);
    await warning.getByRole('button',{name:'Discard retained recovery snapshot',exact:true}).click();await expect(f.editor).toBeEditable();expect(await page.evaluate(key=>localStorage.getItem(key),f.key(f.a.id))).toBeNull();await replaceFirst(f.editor,'T');await expect.poll(async()=>(await f.read(f.a.id)).state.sequence).toBe('T'+f.a.state.sequence.slice(1));clean(f);
  });
  test(`${layout}: storage quota failure retains an editable and exportable memory-only draft`,async({page})=>{
    const f=await fixture(page,layout);await page.addInitScript(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(String(key).startsWith('biolens:draft:'))throw new DOMException('Controlled quota fixture','QuotaExceededError');return original.call(this,key,value);};});
    let release;const gate=new Promise(resolve=>release=resolve),attempts=[];
    await page.route(`**/api/workspaces/${f.a.id}/events`,async route=>{const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();attempts.push(body);await gate;await route.fulfill({status:503,json:{error:'Controlled pending save'}});});
    try{await f.open();await replaceFirst(f.editor,'T');await expect.poll(()=>attempts.length).toBe(1);const warning=page.locator('.studio-bottom-dock .editor-recovery-warning');await expect(warning).toContainText('memory-only');await expect(f.editor).toBeEditable();await f.editor.press('G');const expected='TG'+f.a.state.sequence.slice(1);await expect(f.editor).toHaveValue(expected);const exported=JSON.parse(await downloadedText(page,warning.getByRole('button',{name:'Export current recovery draft',exact:true})));expect(exported.sequence).toBe(expected);expect(exported.journal.operations).toHaveLength(2);expect(await page.evaluate(key=>localStorage.getItem(key),f.key(f.a.id))).toBeNull();expect((await f.read(f.a.id)).state.sequence).toBe(f.a.state.sequence);clean(f);}finally{release();}
  });
  test(`${layout}: delayed acknowledgment in A cannot clear same-locus workspace B recovery`,async({page})=>{
    const f=await fixture(page,layout,{second:true});let release,releaseB;const gate=new Promise(resolve=>release=resolve),gateB=new Promise(resolve=>releaseB=resolve),attempts=[],attemptsB=[];
    await page.route(`**/api/workspaces/${f.a.id}/events`,async route=>{const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();attempts.push(body);await gate;await route.continue();});
    await page.route(`**/api/workspaces/${f.b.id}/events`,async route=>{const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();attemptsB.push(body);await gateB;await route.fulfill({status:503,json:{error:'B save offline'}});});
    try{await f.open();await replaceFirst(f.editor,'T');await expect.poll(()=>attempts.length).toBe(1);await choose(page,f.b.id);await expect(f.editor).toHaveValue(f.b.state.sequence);await replaceFirst(f.editor,'A');const expected='A'+f.b.state.sequence.slice(1);await expect(f.editor).toHaveValue(expected);const before=await page.evaluate(key=>localStorage.getItem(key),f.key(f.b.id));const decoded=decodeEditorDraftSync(before);expect(decoded.status).toBe('ready');expect(decoded.draft.sequence).toBe(expected);
      // The document command queue serializes B behind held A. Inspect B's
      // durable pending recovery first; it cannot report a failed HTTP save yet.
      release();await expect.poll(async()=>(await f.read(f.a.id)).state.sequence).toBe('T'+f.a.state.sequence.slice(1));await expect.poll(()=>attemptsB.length).toBe(1);expect(attemptsB[0].id).toBe(decoded.draft.journal.operations[0].id);await expect(f.editor).toHaveValue(expected);expect(await page.evaluate(key=>localStorage.getItem(key),f.key(f.b.id))).toBe(before);releaseB();await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();expect(decodeEditorDraftSync(await page.evaluate(key=>localStorage.getItem(key),f.key(f.b.id))).draft.sequence).toBe(expected);expect((await f.read(f.b.id)).state.sequence).toBe(f.b.state.sequence);clean(f);}finally{release();releaseB();}
  });
}
