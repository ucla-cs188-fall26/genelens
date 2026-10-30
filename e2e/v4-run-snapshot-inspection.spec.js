import {chooseNavigationInput} from './helpers/navigation-input-profile.js';
import {test,expect} from '@playwright/test';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

// Real saved run and event navigation. The output is an explicitly stored
// synthetic motif fixture; inspection must never execute another computation.
for(const layout of ['Studio','Immersive'])for(const draft of [false,true])test(`${layout}: older unmapped result opens isolated original-sequence geometry${draft?' with a failed-save draft':''}`,async({page},testInfo)=>{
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
 const errors=[],scientific=[],snapshotRequests=[],snapshotWrites=[];let inspecting=false,observingWrites=false;
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&/\/(optimize|train|generate|research|alphafold)\b/.test(path))scientific.push(path);if(inspecting&&(path==='/api/region'||path.startsWith('/api/genome/')))snapshotRequests.push(path);if(observingWrites&&request.method()==='POST'&&path===`/api/workspaces/${work.id}/events`)snapshotWrites.push(request.postDataJSON());});
 await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{userId:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await chooseNavigationInput(page,'mouse');
 const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true}),draftKey=`biolens:draft:${work.id}:custom:old-snapshot:0:+`;let retainedDraft,retainedSelection;
 if(draft){
  // Actor-wide arrangement bytes now require deliberate migration; open the
  // same native textarea through its current visible route in either layout.
  await invokeWorkspaceCommand(page,'Open conventional sequence browser');
  await expect(editor).toBeVisible();
  const failedAttempts=[];
  await page.route(`**/api/workspaces/${work.id}/events`,route=>{
   const request=route.request().postDataJSON();if(request.type!=='edit')return route.continue();
   failedAttempts.push(request);return route.fulfill({status:503,json:{error:'Snapshot inspection controlled write outage'}});
  });
  await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press('T');
  await expect(editor).toHaveValue('T'+work.state.sequence.slice(1));await expect(page.locator('.studio-bottom-dock').getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();
  // A panel acknowledgment does not drain the independent automatic-save timer.
  // Keep the failed draft, but establish exhausted recovery before asserting
  // that snapshot-only interactions produce absolutely no document requests.
  await invokeWorkspaceCommand(page,'Workspace save and synchronization status');
  const status=page.getByRole('dialog',{name:'Workspace save and synchronization status',exact:true});
  await expect(status.getByRole('status')).toHaveText('Automatic save retries exhausted; draft retained. Use Retry pending saves to try again.',{timeout:15000});
  await status.getByRole('button',{name:'Close dialog',exact:true}).click();
  expect(failedAttempts).toHaveLength(4);
  const identity=({id,revision,type,payload})=>({id,revision,type,payload});
  for(const attempt of failedAttempts)expect(identity(attempt)).toEqual(identity(failedAttempts[0]));
  retainedDraft=await page.evaluate(key=>localStorage.getItem(key),draftKey);expect(retainedDraft).toBeTruthy();retainedSelection=await editor.evaluate(node=>[node.selectionStart,node.selectionEnd]);
 }
 // This action is serialized behind earlier document actions. Its acknowledged
 // response and saved panel value establish a barrier, not a timing sleep.
 const panelSaved=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname===`/api/workspaces/${work.id}/events`&&response.request().postDataJSON()?.type==='view'&&response.request().postDataJSON()?.payload?.panel==='analysis');
 await invokeWorkspaceCommand(page,'Design / analysis');const panelResponse=await panelSaved;expect(panelResponse.ok()).toBe(true);await panelResponse.finished();
 await expect.poll(async()=>(await(await page.request.get(`/api/workspaces/${work.id}`)).json()).state.view.panel).toBe('analysis');
 await page.locator('.saved-analyses > button').filter({hasText:/motif/i}).click();
 inspecting=true;await page.getByRole('button',{name:'Focus match 1',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Original run snapshot',exact:true});await expect(dialog).toBeVisible();
 await expect(dialog.locator('canvas')).toHaveAttribute('data-interaction-ready','true');await expect(dialog).toContainText(manifest.id);await expect(dialog).toContainText('original project coordinates 2–4');
 const before=await(await page.request.get(`/api/workspaces/${work.id}`)).json();observingWrites=true;
 const ray=await dialog.locator('canvas').evaluate(node=>{const detail={point:[0,-3,.325],inspectGeometry:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot;});
 await testInfo.attach('original-snapshot-result-ray',{contentType:'application/json',body:JSON.stringify(ray)});
 expect(ray.geometry.truncated).toBe(false);expect(ray.geometry.hits.some(hit=>hit.genomicTarget==='evidence'&&hit.trackId===`result:${manifest.id}`&&hit.recordId===`${manifest.id}:0`)).toBe(true);
 await dialog.getByRole('button',{name:'Snapshot 2D tracks',exact:true}).click();await expect(dialog.getByRole('group',{name:/motif/})).toBeVisible();
 // Human base labels shipped with the explicit native-coordinate disclosure;
 // preserve BOTH interval oracles instead of expecting the obsolete label.
 await dialog.getByText('Original result records (1)',{exact:true}).click();await expect(dialog.getByRole('button',{name:'CC · bases 3–4 · +',exact:true})).toBeVisible();
 await dialog.getByText('Native original record coordinates',{exact:true}).click();await expect(dialog.getByText('Zero-based, end-exclusive [2, 4).',{exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'CC · bases 3–4 · +',exact:true}).click();const mainCanvas=page.locator('main.main .scene:not(.snapshot-scene) canvas').first(),mainPose=()=>mainCanvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const value=detail.snapshot;return value?{position:value.position,quaternion:value.quaternion,target:value.target}:null;}),poseBefore=await mainPose();expect(poseBefore).toBeTruthy();const caption=dialog.getByText(/bp window/),captionBefore=await caption.textContent();await dialog.locator('canvas').hover();await page.mouse.wheel(0,-200);await expect(caption).not.toHaveText(captionBefore);expect(await mainPose()).toEqual(poseBefore);expect(snapshotWrites).toEqual([]);expect(scientific).toEqual([]);expect(snapshotRequests).toEqual([]);await dialog.getByRole('button',{name:'Frame original record 1',exact:true}).click();await dialog.getByRole('button',{name:'Zoom in snapshot',exact:true}).click();await dialog.getByRole('button',{name:'Reset snapshot view',exact:true}).click();
 await dialog.getByRole('button',{name:'Close original run snapshot',exact:true}).focus();await page.keyboard.press('Shift+Tab');expect(await dialog.evaluate(node=>node.contains(document.activeElement))).toBe(true);
 await page.keyboard.press('Control+z');await page.keyboard.press('Home');await page.keyboard.press('f');await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
 const after=await(await page.request.get(`/api/workspaces/${work.id}`)).json();expect(after.state.sequence).toBe(before.state.sequence);expect(after.state.sequenceRevision).toEqual(before.state.sequenceRevision);expect(after.state.annotations).toEqual(before.state.annotations);expect(after.state.view).toEqual(before.state.view);expect(await mainPose()).toEqual(poseBefore);expect(after.events).toEqual(before.events);expect(snapshotWrites).toEqual([]);expect(scientific).toEqual([]);expect(snapshotRequests).toEqual([]);expect(errors).toEqual([]);
 if(draft){await expect(editor).toHaveValue('T'+work.state.sequence.slice(1));expect(await editor.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual(retainedSelection);expect(await page.evaluate(key=>localStorage.getItem(key),draftKey)).toBe(retainedDraft);await expect(page.locator('.studio-bottom-dock').getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();}
});
