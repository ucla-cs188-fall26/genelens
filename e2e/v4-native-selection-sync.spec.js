import {test,expect} from '@playwright/test';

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
