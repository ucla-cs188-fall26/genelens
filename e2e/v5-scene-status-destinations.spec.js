import {fulfillPublishedWorkspaceFixture} from './helpers/published-workspace-fixture.js';
import {workspaceSummary} from '../server/workspace-summary.js';
import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

for(const layout of ['studio','immersive'])test(`${layout}: command destinations focus dialog-owned scene and save controls without invoking them`,async({page})=>{
 const user={id:'v5-scene-status-'+layout,name:'SIMULATED scene/status fixture',guest:false,color:'#66dfb1'},state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-scene-status',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 const original=structuredClone(state),work={id:'v5-scene-status-work-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]},errors=[],writes=[];let overflow=false;
 await page.addInitScript(({userId,workspaceId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(userId)+':'+encodeURIComponent(workspaceId),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:userId,workspaceId,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{userId:user.id,workspaceId:work.id,layout});
 page.on('pageerror',error=>{if(errors.length<32)errors.push(error.message.slice(0,2000));else overflow=true;});
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){const body=request.postData()||'';if(writes.length>=32||Buffer.byteLength(body)>8192)overflow=true;else writes.push({path,method:request.method(),body});return route.fulfill({status:500,json:{error:'Arrival must not mutate documents, retry saves or submit science.'}});}
  let data=work;if(path==='/api/auth/me')data={user};else if(path==='/api/organisms')data=[];else if(path==='/api/workspaces')data=[workspaceSummary(work)];else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};else if(path.includes('/alphafold/')||path.endsWith('/models'))data=[];
  if(path==='/api/workspaces/'+work.id)return fulfillPublishedWorkspaceFixture(route,data);
  await route.fulfill({json:data});
 });
 await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
 async function arrive(label,id,title,{unavailable=false}={}){
  const previous=page.getByRole('dialog',{name:/^(Scene controls|Workspace save and synchronization status)$/});if(await previous.count()){await previous.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(previous).toHaveCount(0);}
  await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(palette).toBeVisible();await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();await expect(palette).toHaveCount(0);
  const dialog=page.getByRole('dialog',{name:title,exact:true});await expect(dialog).toBeVisible();const target=dialog.locator(`[${unavailable?'data-settings-prerequisite':'data-settings-control'}="${id}"]`);await expect(target).toHaveCount(1);await expect(target).toBeVisible();await expect(target).toBeFocused();return {dialog,target};
 }
 const rotation=await arrive('Rotate DNA','settings.navigation.rotation','Scene controls');await expect(rotation.target).toHaveAttribute('type','range');await expect(rotation.target).toHaveValue(String(state.view.rotation));
 const bases=await arrive('Bases representation control','settings.navigation.scale.bases','Scene controls');await expect(bases.target).toHaveText('Bases');
 const tracks=await arrive('2D tracks visibility','settings.navigation.tracks','Scene controls');await expect(tracks.target).toHaveAttribute('aria-pressed','false');
 const metadata=await arrive('Retry chromosome metadata','settings.navigation.metadata.retry','Scene controls',{unavailable:true});await expect(metadata.target).toContainText('No metadata read was started');
 const sync=await arrive('Pause/resume syncing control','settings.status.sync','Workspace save and synchronization status');await expect(sync.target).toHaveText('Pause syncing');
 const retry=await arrive('Retry pending saves control','settings.status.retry','Workspace save and synchronization status',{unavailable:true});await expect(retry.target).toContainText('Arrival did not resubmit');
 await retry.dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(retry.dialog).toHaveCount(0);await expect(page.getByRole('combobox',{name:'Search genome',exact:true})).toBeFocused();
 expect(overflow).toBe(false);expect(writes).toEqual([]);expect(errors).toEqual([]);expect(work.state).toEqual(original);expect(work.revision).toBe(0);expect(work.events).toEqual([]);
});
