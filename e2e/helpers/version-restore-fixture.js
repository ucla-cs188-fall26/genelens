import {expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './workspace-command.js';

export async function restoreJSON(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}

// Genuine server actions only. Recorded analysis is explicitly SIMULATED input,
// not a scientific execution or source qualification.
export async function createRestoreFixture(request){
 const {user}=await restoreJSON(await request.post('/api/auth/guest',{data:{}}));
 let work=await restoreJSON(await request.post('/api/workspaces',{data:{name:'SIMULATED Restore consequences'}}));
 const read=()=>request.get(`/api/workspaces/${work.id}`).then(restoreJSON);
 async function post(type,payload,client=request){const current=await read();const response=await restoreJSON(await client.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}}));work=response.workspace;return work;}
 const sequence='ACGT'.repeat(252),origin=1000,chrom='SIMULATED-restore-original';
 await post('load',{genome:'custom',chrom,start:origin,sequence,source:'SIMULATED',tracks:[{id:'restore-original-track',kind:'custom',name:'SIMULATED original evidence',features:[{id:'restore-feature',start:origin+4,end:origin+10,label:'Original feature',value:.5}]}]});
 await post('annotation',{kind:'text',start:4,end:10,label:'Original restored note',color:'#b789c5'});
 await post('freeformAnnotation',{label:'Original restored sketch',color:'#79b9cd',points:[[.2,.3],[.4,.5]],anchor:{genome:'custom',chrom,sceneLevel:'sequence',center:origin+48,span:96}});
 await post('analysis',{kind:'metabolic',input:{fixture:'SIMULATED recorded input'},result:{status:'SIMULATED recorded result',objective:0,unknown:{original:[null,17]}},manifest:{id:'restore-recorded-analysis',module:'metabolic',valueKind:'simulated'}});
 await post('view',{center:origin+48,span:96,sceneLevel:'sequence',strand:'+',dockOpen:false,camera:null});
 const target=await read(),targetRevision=target.revision;
 await post('load',{genome:'custom',chrom:'SIMULATED-restore-later',start:2000,sequence:'TTGG'.repeat(24),source:'SIMULATED',tracks:[]});
 await post('removeFreeformAnnotation',{id:target.state.freeformAnnotations[0].id});
 await post('analysis',{kind:'metabolic',input:{fixture:'SIMULATED later input'},result:{status:'SIMULATED later result',objective:1}});
 await post('annotation',{kind:'text',start:1,end:3,label:'Later note',color:'#e0b36b'});
 await post('view',{center:2048,span:96,sceneLevel:'sequence',strand:'-',dockOpen:false,camera:null});
 await post('bookmark',{label:'Keep this named version',revision:targetRevision});
 return {user,work,target,targetRevision,read,post};
}

export async function installRestoreResume(page,{user,work},layout){
 await page.addInitScript(({actor,id,layout})=>{
  window.restoreHistoryKeys=[];const ids=new WeakMap();let next=0;const identity=node=>{if(!node)return null;if(!ids.has(node))ids.set(node,++next);return {id:ids.get(node),tag:node.tagName,label:node.getAttribute?.('aria-label')};};
  for(const type of ['keydown','keyup','input','change'])document.addEventListener(type,event=>{const node=event.target;if(!node.matches?.('.history-panel .timeline-slider')||window.restoreHistoryKeys.length>=100)return;const style=getComputedStyle(node),row={type,key:event.key,value:node.value,min:node.min,max:node.max,step:node.step,disabled:node.disabled,inert:!!node.closest('[inert]'),direction:style.direction,target:identity(node),active:identity(document.activeElement)};window.restoreHistoryKeys.push(row);queueMicrotask(()=>{row.defaultPrevented=event.defaultPrevented;row.after=node.value;row.activeAfter=identity(document.activeElement);});requestAnimationFrame(()=>{row.frameValue=node.value;row.connected=node.isConnected;row.frameActive=identity(document.activeElement);});},true);
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));
  localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
 },{actor:user.id,id:work.id,layout});
}

export async function openRestorePreview(page,revision){
 const panel=page.locator('.history-panel'),playback=page.getByRole('region',{name:'Historical playback',exact:true});
 if(!await playback.isVisible()){
  if(!await panel.isVisible())await invokeWorkspaceCommand(page,'History & replay');
  const entry=panel.getByLabel('History revision',{exact:true});await expect(entry).toBeVisible();await entry.press('Home');await expect(playback).toBeVisible();
 }
 // Historical snapshots may show their recorded panel. Its persistent playback
 // controls own subsequent navigation; the full history panel can be hidden.
 const slider=playback.getByLabel('History revision',{exact:true});await expect(slider).toBeVisible();await slider.press('Home');await expect(slider).toHaveValue('0');
 for(let index=0;index<revision;index++){await slider.press('ArrowRight');await expect(slider).toHaveValue(String(index+1));}
 await expect(slider).toHaveValue(String(revision));
 await playback.getByRole('button',{name:'Restore this version',exact:true}).click();
 const preview=page.getByRole('dialog',{name:'Preview version restoration',exact:true});await expect(preview).toBeVisible();return preview;
}
