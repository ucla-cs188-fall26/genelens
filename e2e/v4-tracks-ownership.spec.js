import {test,expect} from '@playwright/test';
for(const layout of ['studio','immersive'])test(`${layout}: optional tracks preserve native editor ownership, draft and layout through graphics recovery`,async({page})=>{
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:`Tracks ownership ${layout}`}})).json();
 async function command(type,payload){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
 await command('load',{genome:'custom',chrom:'tracks',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED',tracks:[]});
 await command('view',{center:120,span:100,sceneLevel:'sequence',strand:'+',camera:null,panel:'explore'});
 const original=structuredClone(work),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));if(!localStorage.getItem(`biolens:layout:${user}`))localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false,tracksOpen:false},immersive:{dockOpen:false,tracksOpen:false}}}));},{user:user.id,id:work.id,layout});
 const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();
 const canvas=page.locator('.scene canvas'),dock=page.locator('.studio-bottom-dock'),editor=dock.getByRole('textbox',{name:'Edit DNA bases directly',exact:true}),tracks=page.getByRole('button',{name:'2D tracks',exact:true}),shelf=page.getByRole('button',{name:'Toggle sequence dock',exact:true}),drawing=dock.locator('.sequence-svg');
 const ready=async()=>{await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(canvas).toHaveAttribute('data-interaction-ready','true');};
 const preferences=()=>page.evaluate(user=>JSON.parse(localStorage.getItem(`biolens:layout:${user}`)),user.id);
 await page.goto('/');await ready();await expect(dock).toBeHidden();await expect(tracks).toHaveAttribute('aria-pressed','false');
 await tracks.click();await expect(drawing).toBeVisible();await expect(editor).toBeHidden();await expect(shelf).toHaveAttribute('aria-pressed','false');
 await tracks.click();await expect(dock).toBeHidden();
 await tracks.click();await shelf.click();await expect(editor).toBeVisible();const originalInput=await editor.elementHandle();
 await tracks.click();await expect(drawing).toHaveCount(0);await expect(editor).toBeVisible();
 // Real pause control retains a dirty edit without relying on a mocked result.
 await page.getByRole('button',{name:'Pause syncing',exact:true}).click();
 const prior=await editor.inputValue();await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press(prior[0]==='N'?'A':'N');
 const draft=await editor.inputValue();expect(draft).not.toBe(prior);
 await editor.evaluate(node=>node.setSelectionRange(3,7));
 for(let cycle=0;cycle<2;cycle++){
  await tracks.click();await expect(tracks).toHaveAttribute('aria-pressed',cycle===0?'true':'false');await expect(editor).toHaveValue(draft);
  expect(await originalInput.evaluate(node=>node===document.querySelector('.sequence-editor-surface [aria-label="Edit DNA bases directly"]'))).toBe(true);expect(await editor.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([3,7]);
 }
 await tracks.click();await shelf.click();await expect(editor).toBeHidden();await expect(drawing).toBeVisible();await shelf.click();await expect(editor).toHaveValue(draft);
 const other=layout==='studio'?'immersive':'studio',switcher=page.getByRole('group',{name:'Workspace layout'});
 await switcher.getByRole('button',{name:other==='studio'?'Studio':'Immersive',exact:true}).click();await expect(page.locator('.app')).toHaveAttribute('data-layout',other);await expect(tracks).toHaveAttribute('aria-pressed','false');await expect(editor).toHaveValue(draft);
 await switcher.getByRole('button',{name:layout==='studio'?'Studio':'Immersive',exact:true}).click();await ready();await expect(tracks).toHaveAttribute('aria-pressed','true');
 let saved=await preferences();expect(saved.arrangements[layout]).toMatchObject({dockOpen:true,tracksOpen:true});expect(saved.arrangements[other]).toMatchObject({dockOpen:false,tracksOpen:false});
 await page.reload();await ready();await expect(editor).toHaveValue(draft);await expect(tracks).toHaveAttribute('aria-pressed','true');
 await shelf.click();await expect(editor).toBeHidden();saved=await preferences();expect(saved.arrangements[layout].dockOpen).toBe(false);
 const lost=await canvas.evaluate(node=>{const gl=node.getContext('webgl2')||node.getContext('webgl'),extension=gl?.getExtension('WEBGL_lose_context');if(!extension)return false;extension.loseContext();return true;});expect(lost).toBe(true);
 await expect(page.locator('.scene-fallback')).toBeVisible();await expect(editor).toHaveValue(draft);await expect(editor).toBeVisible();await expect(tracks).toBeDisabled();await expect(tracks).toHaveAttribute('aria-pressed','true');
 expect((await preferences()).arrangements[layout]).toMatchObject({dockOpen:false,tracksOpen:true});
 await page.getByRole('button',{name:'Retry 3D',exact:true}).click();await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(editor).toBeVisible();await expect(editor).toHaveValue(draft);await expect(tracks).toBeEnabled();
 expect((await preferences()).arrangements[layout]).toMatchObject({dockOpen:false,tracksOpen:true});
 const current=await read();expect(current.state.sequence).toBe(original.state.sequence);expect(current.events.filter(event=>event.type==='edit')).toHaveLength(0);expect(current.events.filter(event=>event.type==='view'&&Object.hasOwn(event.payload,'sequence2d'))).toHaveLength(0);expect(errors).toEqual([]);
});
