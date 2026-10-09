import {test,expect} from '@playwright/test';

// A09: trusted native selection/replacement in each layout and orientation.
// Independent literal DNA oracles, real event server. No physical-touch claim.
for(const layout of ['Studio','Immersive'])for(const strand of ['+','-'])test(`${layout} ${strand}: native replacement records exact canonical interval and full complement`,async({page})=>{
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBe(true);const {user}=await auth.json();
  const created=await page.request.post('/api/workspaces',{data:{name:`A09 ${layout} ${strand}`}});expect(created.ok()).toBe(true);let work=await created.json();
  for(const [type,payload] of [['load',{genome:'custom',chrom:'orientation',start:0,sequence:'AACCGTTA',source:'SIMULATED',tracks:[]}],['view',{center:4,span:36,sceneLevel:'sequence',strand,dockOpen:true,camera:null,reducedMotion:true}]]){
    const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBe(true);work=(await response.json()).workspace;
  }
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{userId:user.id,id:work.id,layout});
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(editor).toHaveValue(strand==='+'?'AACCGTTA':'TAACGGTT');
  // Displayed [1,4) is canonical [1,4) forward, [4,7) reverse.
  await editor.focus();await editor.press('Control+Home');await editor.press('ArrowRight');await editor.press('Shift+ArrowRight');await editor.press('Shift+ArrowRight');await editor.press('Shift+ArrowRight');
  expect(await editor.evaluate(node=>[node.selectionStart,node.selectionEnd,node.value.slice(node.selectionStart,node.selectionEnd)])).toEqual([1,4,strand==='+'?'ACC':'AAC']);
  await page.keyboard.insertText('AG');
  const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBe(true);return response.json();};
  await expect.poll(async()=>(await read()).state.sequence).toBe(strand==='+'?'AAGGTTA':'AACCCTA');
  await expect(editor).toHaveValue(strand==='+'?'AAGGTTA':'TAGGGTT');
  const saved=await read(),edits=saved.events.filter(event=>event.type==='edit');expect(edits).toHaveLength(1);expect(edits[0].payload).toMatchObject(strand==='+'?{start:1,end:4,sequence:'AG'}:{start:4,end:7,sequence:'CT'});expect(edits[0].userId).toBe(user.id);expect(saved.state.reference).toBe('AACCGTTA');expect(saved.state.view.strand).toBe(strand);
  await page.locator('.studio-menu > summary').filter({hasText:/^Edit$/}).click();await page.getByRole('button',{name:/^Undo my last change/}).click();await expect.poll(async()=>(await read()).state.sequence).toBe('AACCGTTA');await expect(editor).toHaveValue(strand==='+'?'AACCGTTA':'TAACGGTT');expect(errors).toEqual([]);
});
