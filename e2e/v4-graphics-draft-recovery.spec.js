import {test,expect} from '@playwright/test';
import {decodeEditorDraftSync} from '../shared/editor-draft-codec.js';

// A25: browser WebGL extension loss, not a synthetic DOM notification. This
// exercises software-renderer recovery; it does not claim physical GPU reset.
for(const layout of ['studio','immersive'])test(`${layout}: actual graphics loss exposes a collapsed pending draft and saves its original operation once`,async({page})=>{
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
  const created=await page.request.post('/api/workspaces',{data:{name:`A25 pending draft ${layout}`}});expect(created.ok()).toBeTruthy();let work=await created.json();
  const original='ACGT'.repeat(24),expected='T'+original.slice(1);
  for(const [type,payload] of [['load',{genome:'custom',chrom:'graphics-recovery',start:0,sequence:original,source:'SIMULATED',tracks:[]}],['view',{center:48,span:72,sceneLevel:'sequence',dockOpen:true}]]){
    const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
  }
  const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json(),key=`biolens:draft:${work.id}:custom:graphics-recovery:0:+`;
  await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{user:user.id,id:work.id,layout});
  const errors=[],scientific=[],attempts=[];page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(request.method()==='POST'&&/\/optimize\/|\/research\/(rare|tissue|nanopore)$|\/train$|\/generate$|\/alphafold\/(jobs|similarity)$/.test(new URL(request.url()).pathname))scientific.push(request.url());});
  let release;const held=new Promise(resolve=>release=resolve);
  await page.route(`**/api/workspaces/${work.id}/events`,async route=>{
    const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();attempts.push(body);
    if(attempts.length===1){await held;return route.fulfill({status:503,json:{error:'Controlled pending save outage'}});}
    return route.continue();
  });
  try{
    await page.goto('/');const canvas=page.locator('.scene canvas'),dock=page.locator('.studio-bottom-dock'),editor=dock.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
    await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
    await expect(editor).toHaveValue(original);await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press('T');
    await expect(editor).toHaveValue(expected);await expect.poll(()=>attempts.length).toBe(1);
    const raw=await page.evaluate(key=>localStorage.getItem(key),key),decoded=decodeEditorDraftSync(raw);
    expect(decoded.status).toBe('ready');expect(decoded.draft.sequence).toBe(expected);expect(decoded.draft.journal.operations).toHaveLength(1);
    expect(decoded.draft.journal.operations[0].id).toBe(attempts[0].id);expect(attempts[0].payload).toMatchObject({start:0,end:1,sequence:'T'});
    await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();await expect(dock).toBeHidden();
    const preference=()=>page.evaluate(({user,layout})=>JSON.parse(localStorage.getItem(`biolens:layout:${user}`)).arrangements[layout].dockOpen,{user:user.id,layout});
    await expect.poll(preference).toBe(false);const oldCanvas=await canvas.elementHandle();
    const lost=await canvas.evaluate(node=>{const gl=node.getContext('webgl2')||node.getContext('webgl'),extension=gl?.getExtension('WEBGL_lose_context');if(!extension)return false;extension.loseContext();return true;});
    expect(lost,'WEBGL_lose_context must actually be available; no synthetic fallback').toBe(true);
    await expect(page.locator('.scene-fallback')).toBeVisible();await expect(page.getByRole('alert').filter({hasText:'Graphics are unavailable'})).toBeVisible();
    await expect(dock).toBeVisible();await expect(editor).toHaveValue(expected);await expect(editor).toBeEditable();
    await expect(page.getByRole('button',{name:'Retry 3D',exact:true})).toBeVisible();expect(await preference()).toBe(false);
    expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe(raw);
    expect((await read()).state.sequence).toBe(original);expect((await read()).events.filter(event=>event.type==='edit')).toEqual([]);expect(attempts).toHaveLength(1);
    release();await expect(dock.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();
    await dock.getByRole('button',{name:'Retry sync',exact:true}).click();
    await expect.poll(async()=>(await read()).state.sequence).toBe(expected);await expect(page.locator('.save-state')).toContainText('all changes saved');
    const after=await read(),edits=after.events.filter(event=>event.type==='edit');expect(edits).toHaveLength(1);expect(edits[0]).toMatchObject({id:attempts[0].id,userId:user.id,payload:{start:0,end:1,sequence:'T'}});
    expect(attempts).toHaveLength(2);expect(new Set(attempts.map(request=>request.id))).toEqual(new Set([edits[0].id]));
    await expect.poll(()=>page.evaluate(key=>localStorage.getItem(key),key)).toBeNull();
    await page.getByRole('button',{name:'Retry 3D',exact:true}).click();await expect(canvas).toHaveAttribute('data-interaction-ready','true');
    expect(await oldCanvas.evaluate(node=>node===document.querySelector('.scene canvas'))).toBe(false);
    await expect(page.locator('.scene-fallback')).toHaveCount(0);expect(await preference()).toBe(false);await expect(dock).toBeHidden();
    await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();await expect(editor).toHaveValue(expected);
    expect((await read()).events.filter(event=>event.type==='edit')).toEqual(edits);expect(scientific).toEqual([]);expect(errors).toEqual([]);
  }finally{release();}
});
