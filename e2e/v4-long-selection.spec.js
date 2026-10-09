import {test,expect} from '@playwright/test';

async function fixture(page){
 const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();let work=await (await page.request.post('/api/workspaces',{data:{name:'Exact long selection'}})).json();const sequence='AACG'.repeat(200);
 for(const [type,payload] of [['load',{genome:'custom',chrom:'long-selection',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:300,span:800,sceneLevel:'sequence',dockOpen:false}]]){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok()).toBe(true);work=(await response.json()).workspace;}
 await page.addInitScript(({id,userId})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+userId,JSON.stringify({workspaceId:id}));},{id:work.id,userId:user.id});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');return {id:work.id,sequence,read:async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json()};
}
async function selectLong(page){
 await page.locator('.studio-menu > summary').filter({hasText:/^Annotate$/}).click();await page.getByRole('button',{name:'Highlight interval',exact:true}).click();
 await page.getByLabel('Selection first base',{exact:true}).fill('101');await page.getByLabel('Selection last base',{exact:true}).fill('500');await page.getByRole('button',{name:'Select exact interval',exact:true}).click();
 await page.locator('.studio-menu > summary').filter({hasText:/^Edit$/}).click();await page.getByRole('button',{name:'Edit DNA directly',exact:true}).click();
 return page.getByRole('region',{name:'Local sequence lens'}).getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
}
for(const reverse of [false,true])test(`400-base replacement preserves full target with200-character ${reverse?'reverse':'forward'} lens`,async({page})=>{
 const f=await fixture(page);let editor=await selectLong(page);
 if(reverse){await page.getByRole('region',{name:'Local sequence lens'}).getByRole('button',{name:'Reverse complement',exact:true}).click();editor=await selectLong(page);}
 await expect(editor).toBeFocused();expect((await editor.inputValue()).length).toBeLessThanOrEqual(200);
 await page.keyboard.type('AC');const preview=page.getByRole('dialog',{name:'Review bulk DNA edit'});await expect(preview.getByRole('textbox',{name:'Reviewed replacement DNA'})).toHaveValue('AC');await expect(preview).toContainText('Replace 400 bases with 2 bases');await expect(preview).toContainText('[100, 500)');expect((await f.read()).state.sequence).toBe(f.sequence);
 await preview.getByRole('button',{name:'Apply bulk edit',exact:true}).click();const expected=f.sequence.slice(0,100)+(reverse?'GT':'AC')+f.sequence.slice(500);await expect.poll(async()=>(await f.read()).state.sequence).toBe(expected);const edits=(await f.read()).events.filter(event=>event.type==='edit');expect(edits).toHaveLength(1);expect(edits[0].payload.start).toBe(100);expect(edits[0].payload.end).toBe(500);
});
test('explicit select-all replaces only native window instead of retained external interval',async({page})=>{
 const f=await fixture(page),editor=await selectLong(page);await editor.press('ControlOrMeta+A');await page.keyboard.insertText('T');await expect(page.getByRole('dialog',{name:'Review bulk DNA edit'})).toHaveCount(0);await expect.poll(async()=>(await f.read()).events.filter(event=>event.type==='edit').length).toBe(1);const event=(await f.read()).events.find(event=>event.type==='edit');expect(event.payload.end-event.payload.start).toBe(200);
});
test('paste followed by typing creates separate semantic undo units',async({page})=>{
 const f=await fixture(page),editor=await selectLong(page);await editor.press('ArrowRight');
 // Deterministic clipboard delivery exercises the real paste handler, not OS clipboard permissions.
 await editor.evaluate(node=>{const data=new DataTransfer();data.setData('text','AC');node.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));});
 await expect.poll(async()=>(await f.read()).events.filter(event=>event.type==='edit').length).toBe(1);const afterPaste=(await f.read()).state.sequence;
 await page.keyboard.insertText('T');await expect.poll(async()=>(await f.read()).events.filter(event=>event.type==='edit').length).toBe(2);const edits=(await f.read()).events.filter(event=>event.type==='edit');expect(edits[0].payload.transactionId).not.toBe(edits[1].payload.transactionId);
 await page.getByRole('region',{name:'Local sequence lens'}).getByRole('button',{name:'Undo',exact:true}).click();await expect.poll(async()=>(await f.read()).state.sequence).toBe(afterPaste);
});
test('strand change retains original full-target preview and rejects application without edits',async({page})=>{
 const f=await fixture(page),editor=await selectLong(page);await page.keyboard.insertText('AC');
 const preview=page.getByRole('dialog',{name:'Review bulk DNA edit'});await expect(preview).toContainText('[100, 500); + input strand');
 const original=await preview.locator('p').first().textContent();await page.getByRole('region',{name:'Local sequence lens'}).getByRole('button',{name:'Reverse complement',exact:true}).click();
 await expect(editor.locator('..').locator('.inline-editor-heading')).toContainText(' - strand');
 await expect(preview.locator('p').first()).toHaveText(original);await preview.getByRole('button',{name:'Apply bulk edit',exact:true}).click();
 await expect(page.getByText('DNA or source changed after preview. Preview retained; cancel and select the target again.',{exact:true})).toBeVisible();
 await expect(preview.locator('p').first()).toHaveText(original);expect((await f.read()).state.sequence).toBe(f.sequence);expect((await f.read()).events.filter(event=>event.type==='edit')).toEqual([]);
});
for(const change of ['revision','source'])test(`${change} change retains original preview and adds no proposed edit`,async({page})=>{
 const f=await fixture(page),editor=await selectLong(page);await page.keyboard.insertText('AC');const preview=page.getByRole('dialog',{name:'Review bulk DNA edit'});await expect(preview).toContainText('[100, 500)');const original=await preview.locator('p').first().textContent(),before=await f.read();
 const payload=change==='revision'?{start:100,end:101,sequence:'T'}:{genome:'custom',chrom:'different-source',start:0,sequence:'T'.repeat(f.sequence.length),source:'SIMULATED',tracks:[]};
 const response=await page.request.post(`/api/workspaces/${f.id}/events`,{data:{id:crypto.randomUUID(),revision:before.revision,type:change==='revision'?'edit':'load',payload}});expect(response.ok()).toBe(true);const authoritative=(await response.json()).workspace;
 // A visible native sequence change proves the component received the new document.
 if(change==='revision')await expect(editor).toHaveValue(/T/);else await expect(editor).toHaveValue(/^T+$/);
 await expect(preview.locator('p').first()).toHaveText(original);await preview.getByRole('button',{name:'Apply bulk edit',exact:true}).click();await expect(page.getByText('DNA or source changed after preview. Preview retained; cancel and select the target again.',{exact:true})).toBeVisible();await expect(preview.locator('p').first()).toHaveText(original);
 const after=await f.read();expect(after.state.sequence).toBe(authoritative.state.sequence);expect(after.events.filter(event=>event.type==='edit')).toEqual(authoritative.events.filter(event=>event.type==='edit'));
});
test('reload retains inert source-bound preview and replay cannot apply it',async({page})=>{
 const f=await fixture(page);await selectLong(page);await page.keyboard.insertText('AC');let preview=page.getByRole('dialog',{name:'Review bulk DNA edit'});await expect(preview).toContainText('[100, 500)');const original=await preview.locator('p').first().textContent();
 await page.reload();await expect(preview.locator('p').first()).toHaveText(original);expect((await f.read()).state.sequence).toBe(f.sequence);expect((await f.read()).events.filter(event=>event.type==='edit')).toEqual([]);
 await page.locator('.studio-menu > summary').filter({hasText:/^Edit$/}).click();await page.getByRole('button',{name:'History & replay',exact:true}).click();await page.getByRole('slider',{name:'History revision',exact:true}).fill('1');
 const apply=page.getByRole('button',{name:'Apply bulk edit',exact:true});if(await apply.count())await expect(apply).toBeDisabled();expect((await f.read()).events.filter(event=>event.type==='edit')).toEqual([]);
 await page.getByRole('button',{name:'Return to live',exact:true}).first().click();await expect(preview.locator('p').first()).toHaveText(original);expect((await f.read()).state.sequence).toBe(f.sequence);
});
test('review text retains invalid symbols for correction without changing exact target',async({page})=>{
 const f=await fixture(page);await selectLong(page);await page.keyboard.type('AC');const preview=page.getByRole('dialog',{name:'Review bulk DNA edit'}),replacement=preview.getByRole('textbox',{name:'Reviewed replacement DNA'});await replacement.fill('ACU-');await expect(replacement).toHaveValue('ACU-');await expect(preview.getByRole('button',{name:'Apply bulk edit'})).toBeDisabled();await expect(preview).toContainText('[100, 500)');expect((await f.read()).state.sequence).toBe(f.sequence);
 await page.reload();await expect(replacement).toHaveValue('ACU-');await replacement.fill('GT');await expect(preview.getByRole('button',{name:'Apply bulk edit'})).toBeEnabled();await preview.getByRole('button',{name:'Apply bulk edit'}).click();await expect.poll(async()=>(await f.read()).state.sequence).toBe(f.sequence.slice(0,100)+'GT'+f.sequence.slice(500));
});
