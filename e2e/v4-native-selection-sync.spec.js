import {test,expect} from '@playwright/test';

// Additive two-user inventory coverage below leaves the four native-caret
// cases intact. Real server/socket updates, not injected evidence or selections.

// Programmatic native selection is a correctness probe, not physical AT input.
// No synthetic document selectionchange, typing, or benchmark preparation waits.
for(const layout of ['Studio','Immersive'])for(const strand of ['+','-'])test(`${layout} ${strand}: native selection without typing updates the canonical target and preserves owned feature echoes`,async({page})=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBe(true);const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:`Native selection ${layout} ${strand}`}});expect(created.ok()).toBe(true);let work=await created.json();
 const sequence='AACCGTTA'.repeat(12);
 for(const [type,payload] of [['load',{genome:'custom',chrom:'native-selection',start:0,sequence,source:'SIMULATED',tracks:[{id:'receipt',name:'Receipt evidence',kind:'custom',enabled:true,features:[{id:'receipt-gene',name:'Receipt gene',kind:'gene',start:40,end:44}]}]}],['view',{center:48,span:96,sceneLevel:'sequence',strand,dockOpen:true,camera:null,reducedMotion:true}]]){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBe(true);work=(await response.json()).workspace;
 }
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{userId:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
 const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
 await expect(editor).toHaveValue(strand==='+'?sequence:'TAACGGTT'.repeat(12));
 await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');
 await editor.evaluate(node=>node.setSelectionRange(4,7));
 await expect(page.locator('.studio-bottom-dock .sequence-focus-status')).toContainText(strand==='+'?'Replace bases 5–7 (3 bp)':'Replace bases 90–92 (3 bp)');
 expect(await editor.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([4,7]);
 // Selecting a named record establishes an owned caret, whose native echo must
 // not replace rich feature metadata with the generic Selected sequence label.
 await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();await page.getByRole('button',{name:'Accessible feature list',exact:true}).click();
 await page.getByRole('region',{name:'Accessible genomic features'}).getByRole('button',{name:/Receipt gene/}).click();
 await editor.focus();await expect(page.getByRole('heading',{name:'Receipt gene',exact:true})).toBeVisible();
 await editor.evaluate(node=>node.dispatchEvent(new Event('select',{bubbles:true})));
 await expect(page.getByRole('heading',{name:'Receipt gene',exact:true})).toBeVisible();
 // A genuine differing native selection remains allowed after that receipt.
 await editor.evaluate(node=>node.setSelectionRange(8,11));
 await expect(page.locator('.studio-bottom-dock .sequence-focus-status')).toContainText(strand==='+'?'Replace bases 9–11 (3 bp)':'Replace bases 86–88 (3 bp)');
 const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBe(true);const saved=await response.json();expect(saved.state.sequence).toBe(sequence);expect(saved.events.filter(event=>event.type==='edit')).toEqual([]);expect(errors).toEqual([]);
});

for(const layout of ['Studio','Immersive'])test(`${layout}: followed viewport clamps accessible feature pages before ordinary inspection pauses follow`,async({page,browser},testInfo)=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBe(true);const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:'SIMULATED followed feature inventory'}});expect(created.ok()).toBe(true);let work=await created.json();
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBe(true);return response.json();};
 const send=async(request,type,payload)=>{const current=await read(),response=await request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});expect(response.ok(),await response.text()).toBe(true);return response.json();};
 const sequence='ACGT'.repeat(512),features=Array.from({length:101},(_,index)=>({id:'paging-record-'+index,name:'Paging record '+index,start:index*20,end:index*20+2}));
 await send(page.request,'load',{genome:'custom',chrom:'followed-inventory',start:0,sequence,source:'SIMULATED',tracks:[{id:'paging-source',label:'SIMULATED paging source',kind:'custom',features}]});
 await send(page.request,'view',{center:1010,span:2040,sceneLevel:'sequence',dockOpen:false,camera:null});const original=(await read()).state,errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:false,orfs:false,guides:false,primers:false}));},{userId:user.id,id:work.id,layout});
 const inviteResponse=await page.request.post(`/api/workspaces/${work.id}/invite`,{data:{role:'editor'}});expect(inviteResponse.ok()).toBe(true);const invite=await inviteResponse.json(),context=await browser.newContext();
 try{
  const peer=await context.newPage();peer.on('pageerror',error=>errors.push('peer: '+error.message));const peerAuth=await peer.request.post('/api/auth/guest',{data:{}});expect(peerAuth.ok()).toBe(true);const other=await peerAuth.json();expect((await peer.request.post('/api/join',{data:{invite:invite.invite}})).ok()).toBe(true);
  await peer.addInitScript(()=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:false,orfs:false,guides:false,primers:false}));});await peer.goto('/');await expect(peer.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout.toLowerCase());const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('.collaborator')).toHaveCount(2);
  await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();await page.getByRole('button',{name:`Follow ${other.user.name}`,exact:true}).click();await expect(page.locator('.follow-status')).toContainText(other.user.name);
  await send(peer.request,'view',{center:1010,span:2040,sceneLevel:'sequence',camera:null});
  const resumed=()=>page.evaluate(({user,id})=>JSON.parse(localStorage.getItem(`biolens:resume:${user}:${id}`)||'null'),{user:user.id,id:work.id});await expect.poll(async()=>(await resumed())?.view.center).toBe(1010);await expect.poll(async()=>(await resumed())?.view.span).toBe(2040);
  await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();await page.getByRole('button',{name:'Accessible feature list',exact:true}).click();const inventory=page.getByRole('region',{name:'Accessible genomic features',exact:true});
  await expect(inventory).toContainText('101 loaded records in view. Page 1.');const next=inventory.getByRole('button',{name:'Next records',exact:true});await next.focus();await next.press('Enter');await expect(inventory).toContainText('Page 2.');await next.press('Enter');await expect(inventory).toContainText('Page 3.');await expect(inventory.locator('li')).toHaveCount(1);await expect(inventory.getByRole('button',{name:/^Paging record 100 ·/})).toBeVisible();await expect(page.locator('.follow-status')).toContainText(other.user.name);
  // A real collaborator view narrows to only source record50 [1000,1002).
  await send(peer.request,'view',{center:1001,span:12,sceneLevel:'sequence',camera:null});await expect.poll(async()=>(await resumed())?.view.center).toBe(1001);await expect.poll(async()=>(await resumed())?.view.span).toBe(12);
  await expect(inventory).toContainText('1 loaded records in view. Page 1.');await expect(inventory.locator('li')).toHaveCount(1);const target=inventory.getByRole('button',{name:/^Paging record 50 · 1001–1002$/});await expect(target).toBeVisible();await expect(next).toBeDisabled();await expect(inventory.getByRole('button',{name:'Previous records',exact:true})).toBeDisabled();await expect(page.locator('.follow-status')).toContainText(other.user.name);
  const camera=()=>canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const value=detail.snapshot;return value?{position:value.position,quaternion:value.quaternion,target:value.target}:null;});
  let pose,prior,stable=0;await expect.poll(async()=>{pose=await camera();stable=pose&&JSON.stringify(pose)===JSON.stringify(prior)?stable+1:0;prior=pose;return stable>=2;}).toBe(true);const before=await read();
  await target.focus();await target.press('Enter');await expect(inventory).toHaveCount(0);await expect(page.locator('.follow-status')).toHaveCount(0);await expect(page.getByRole('heading',{name:'Paging record 50',exact:true})).toBeVisible();
  await expect.poll(async()=>(await read()).events.slice(before.events.length).filter(event=>event.type==='selection').length).toBe(1);expect(await camera()).toEqual(pose);const final=await read();expect(final.state.view.center).toBe(1001);expect(final.state.view.span).toBe(12);expect(final.state.sequence).toBe(sequence);expect(final.state.reference).toBe(original.reference);expect(final.state.tracks).toEqual(original.tracks);expect(final.state.annotations).toEqual(original.annotations);expect(final.events.slice(before.events.length).map(event=>event.type)).toEqual(['selection']);const selectedEvent=final.events.at(-1);expect(selectedEvent.userId).toBe(user.id);expect(selectedEvent.payload).toEqual({start:1000,end:1002,name:'Paging record 50'});expect(final.state.selection).toMatchObject({start:1000,end:1002,name:'Paging record 50'});expect(final.state.tracks[0].features.find(record=>record.id==='paging-record-50')).toEqual(features[50]);expect(errors).toEqual([]);
  await testInfo.attach('followed-feature-inventory',{body:JSON.stringify({layout,source:'SIMULATED',loadedRecords:101,priorPage:3,narrowedRecord:features[50],finalView:final.state.view,events:final.events.slice(before.events.length),errors},null,2),contentType:'application/json'});
 }finally{await context.close();}
});
