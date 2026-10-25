import {openExactPrecision} from './helpers/exact-precision.js';
import {test,expect} from '@playwright/test';
import {withSceneControl} from './helpers/scene-controls.js';

for(const layout of ['studio','immersive'])test(`${layout}: closed-editor broad scene typing preserves first N and immediate following native character exactly once`,async({page})=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBe(true);const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:`Scene typing ${layout}`}});expect(created.ok()).toBe(true);let work=await created.json();const sequence='ACGT'.repeat(125);
 for(const [type,payload] of [['load',{genome:'custom',chrom:'scene-typing',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:250,span:500,sceneLevel:'sequence',strand:'+',dockOpen:false,camera:null,reducedMotion:true}]]){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBe(true);work=(await response.json()).workspace;
 }
 await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false,tracksOpen:false},immersive:{dockOpen:false,tracksOpen:false}}}));},{userId:user.id,id:work.id,layout});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBe(true);return response.json();};
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await withSceneControl(page,'Select DNA in 3D',async button=>{if(await button.getAttribute('aria-pressed')!=='true')await button.click();});
 await openExactPrecision(page);
await page.getByLabel('Selection first base',{exact:true}).fill('5');await page.getByLabel('Selection last base',{exact:true}).fill('8');await page.getByRole('button',{name:'Select exact interval',exact:true}).click();
 await page.getByRole('button',{name:'Close exact tools',exact:true}).click();
 await expect(page.getByRole('region',{name:'Local sequence lens',exact:true})).toHaveCount(0);await expect(page.locator('.studio-bottom-dock .sequence-editor-surface')).toBeHidden();
 const viewport=page.getByLabel('3D genome viewport',{exact:true});await viewport.focus();await expect(viewport).toBeFocused();
 // Physical keyboard input; no synthetic change/beforeinput, injected textarea
 // value, fabricated selection or edit API substitutes for the first character.
 await page.keyboard.type('NC',{delay:0});
 const surface=layout==='immersive'?page.getByRole('region',{name:'Local sequence lens',exact:true}):page.locator('.studio-bottom-dock .sequence-editor-surface');
 const editor=surface.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(editor).toBeVisible();await expect(editor).toBeFocused();
 await expect.poll(async()=>(await read()).state.sequence).toBe(sequence.slice(0,4)+'NC'+sequence.slice(8));
 const saved=await read(),edits=saved.events.filter(event=>event.type==='edit');expect(edits).toHaveLength(2);expect(edits.map(event=>[event.payload.start,event.payload.end,event.payload.sequence])).toEqual([[4,8,'N'],[5,5,'C']]);expect(edits[0].payload.transactionId).toBe(edits[1].payload.transactionId);
 expect(saved.state.annotations).toEqual([]);expect(saved.state.view.span).toBe(500);expect(saved.state.view.center).toBe(250);expect(saved.state.view.sceneLevel).toBe('sequence');await expect(page.locator('aside.inspector.open')).toHaveCount(0);await expect(page.getByText('Discard retained scene typing',{exact:true})).toHaveCount(0);expect(errors).toEqual([]);
 if(layout==='immersive')await expect(page.locator('.studio-bottom-dock .sequence-editor-surface')).toBeHidden();else await expect(page.getByRole('region',{name:'Local sequence lens',exact:true})).toHaveCount(0);
});
