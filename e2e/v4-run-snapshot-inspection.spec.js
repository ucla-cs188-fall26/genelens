import {test,expect} from '@playwright/test';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';

// Real saved run and event navigation. The output is an explicitly stored
// synthetic motif fixture; inspection must never execute another computation.
for(const layout of ['Studio','Immersive'])test(`${layout}: older unmapped result opens isolated original-sequence geometry`,async({page})=>{
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();let work=await(await page.request.post('/api/workspaces',{data:{name:'Original run snapshot'}})).json();
 const send=async(type,payload)=>{const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBe(true);work=(await response.json()).workspace;};
 const sequence='AACCGGTT'.repeat(12);
 await send('load',{genome:'custom',chrom:'old-snapshot',start:0,sequence,source:'SIMULATED',tracks:[]});
 const input={sequence,pattern:'CC'},result={status:'completed',pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'}]};
 const captured=await createAnalysisRun({module:'motif',input,state:work.state,workspaceId:work.id});
 // Legacy runs retained sequence before coordinateMap was introduced.
 const legacy=structuredClone(captured);delete legacy.source.coordinateMap;
 const manifest=finishAnalysisRun(legacy,'completed',{output:result});
 await send('analysis',{kind:'motif',input,result,manifest});
 await send('edit',{start:2,end:4,sequence:'TT'});
 await send('annotation',{kind:'highlight',start:8,end:12,label:'Retain current annotation',color:'#f6bd60'});
 await send('view',{center:48,span:96,sceneLevel:'sequence',dockOpen:true,reducedMotion:true});
 const errors=[],scientific=[],snapshotRequests=[];let inspecting=false;
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&/\/(optimize|train|generate|research|alphafold)\b/.test(path))scientific.push(path);if(inspecting&&(path==='/api/region'||path.startsWith('/api/genome/')))snapshotRequests.push(path);});
 await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{userId:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await page.getByRole('button',{name:'Optimization studio',exact:true}).click();
 await page.locator('.saved-analyses > button').filter({hasText:/motif/i}).click();
 const before=await(await page.request.get(`/api/workspaces/${work.id}`)).json();
 inspecting=true;await page.getByRole('button',{name:'Focus match 1',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Original run snapshot',exact:true});await expect(dialog).toBeVisible();
 await expect(dialog.locator('canvas')).toHaveAttribute('data-interaction-ready','true');await expect(dialog).toContainText(manifest.id);await expect(dialog).toContainText('original project coordinates 2–4');
 await dialog.getByRole('button',{name:'Snapshot 2D tracks',exact:true}).click();await expect(dialog.getByRole('group',{name:/motif/})).toBeVisible();
 await dialog.getByText('Original result records (1)',{exact:true}).click();await expect(dialog.getByRole('button',{name:'CC · 2–4 · +',exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'CC · 2–4 · +',exact:true}).click();await dialog.getByRole('button',{name:'Zoom in snapshot',exact:true}).click();await dialog.getByRole('button',{name:'Reset snapshot view',exact:true}).click();
 await dialog.getByRole('button',{name:'Close original run snapshot',exact:true}).focus();await page.keyboard.press('Shift+Tab');expect(await dialog.evaluate(node=>node.contains(document.activeElement))).toBe(true);
 await page.keyboard.press('Control+z');await page.keyboard.press('Home');await page.keyboard.press('f');await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
 const after=await(await page.request.get(`/api/workspaces/${work.id}`)).json();expect(after.state.sequence).toBe(before.state.sequence);expect(after.state.sequenceRevision).toEqual(before.state.sequenceRevision);expect(after.state.annotations).toEqual(before.state.annotations);expect(after.events.slice(before.events.length).filter(event=>!['view','selection'].includes(event.type))).toEqual([]);expect(scientific).toEqual([]);expect(snapshotRequests).toEqual([]);expect(errors).toEqual([]);
});
