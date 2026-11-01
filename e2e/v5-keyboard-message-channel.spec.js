import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {findVisibleSequenceContact} from './helpers/visible-sequence-contact.js';
const json=async response=>{if(!response.ok())throw Error('Fixture HTTP '+response.status()+': '+await response.text());return response.json();};

// Genuine production fallback journey, not Safari or timing certification.
// Only scheduler.postTask is unavailable; native MessageChannel is untouched.
for(const layout of ['studio','immersive'])test(`${layout}: native MessageChannel keyboard fallback preserves held repeats and input ownership`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED MessageChannel keyboard journey'}}));
 for(const[type,payload]of [['load',{genome:'custom',chrom:'message-channel-fixture',start:1000,sequence:'ACGT'.repeat(250),source:'SIMULATED',tracks:[]}],['view',{center:1500,span:72,sceneLevel:'sequence',geneView:false,dockOpen:false,camera:null}]])work=(await json(await page.request.post('/api/workspaces/'+work.id+'/events',{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{
  const originalMessageChannel=globalThis.MessageChannel,before=typeof globalThis.scheduler?.postTask;
  if(globalThis.scheduler)Object.defineProperty(globalThis.scheduler,'postTask',{value:undefined,configurable:true});
  const events=[];let overflow=false;document.addEventListener('keydown',event=>{if(event.key!=='ArrowRight')return;if(events.length>=32){overflow=true;return;}events.push({key:event.key,repeat:event.repeat,trusted:event.isTrusted,viewer:!!event.target.closest?.('[aria-label="3D genome viewport"]')});},true);
  globalThis.__messageChannelKeyboardEvidence=()=>({postTaskBefore:before,postTaskAfter:typeof globalThis.scheduler?.postTask,messageChannelType:typeof globalThis.MessageChannel,nativeConstructorUnchanged:globalThis.MessageChannel===originalMessageChannel,nativeConstructor:String(originalMessageChannel).includes('[native code]'),events:[...events],overflow});
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:work.id,layout});
 const errors=[],jobs=[],posts=[];let overflow=false,originalCanvas,held=false,initialContact,finalContact,capabilities,final;
 page.on('pageerror',error=>{if(errors.length>=16)overflow=true;else errors.push(error.message);});page.on('request',request=>{if(request.method()!=='POST')return;const path=new URL(request.url()).pathname;if(/^\/api\/(?:optimize|research|train|generate|alphafold)(?:\/|$)/.test(path)){if(jobs.length>=16)overflow=true;else jobs.push(path);}if(path==='/api/workspaces/'+work.id+'/events'){if(posts.length>=32)overflow=true;else posts.push(request.postDataJSON());}});
 const read=()=>page.request.get('/api/workspaces/'+work.id).then(json);
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('main.main .scene canvas').first(),viewer=page.getByRole('region',{name:'3D genome viewport',exact:true});await expect(canvas).toHaveAttribute('data-interaction-ready','true');originalCanvas=await canvas.elementHandle();
  capabilities=await page.evaluate(()=>globalThis.__messageChannelKeyboardEvidence());expect(capabilities.postTaskAfter).toBe('undefined');expect(capabilities.messageChannelType).toBe('function');expect(capabilities.nativeConstructorUnchanged).toBe(true);expect(capabilities.nativeConstructor).toBe(true);
  initialContact=await findVisibleSequenceContact(page,work.state);await viewer.focus();await expect(viewer).toBeFocused();
  await page.keyboard.down('ArrowRight');held=true;for(let index=0;index<4;index++)await page.keyboard.down('ArrowRight');
  // Original right-arrow semantics: five trusted steps, each10% of72bp =36bp.
  // The fixture starts well within bounds; no expected value comes from output.
  await expect.poll(async()=>(await read()).state.view.center).toBeCloseTo(1536,8);await page.keyboard.up('ArrowRight');held=false;
  final=await read();expect(final.state.view.span).toBe(72);finalContact=await findVisibleSequenceContact(page,final.state);
  const native=await page.evaluate(()=>globalThis.__messageChannelKeyboardEvidence());expect(native.events.filter(event=>event.viewer)).toHaveLength(5);expect(native.events.filter(event=>event.viewer).map(event=>[event.trusted,event.repeat])).toEqual([[true,false],[true,true],[true,true],[true,true],[true,true]]);expect(native.overflow).toBe(false);
  await invokeWorkspaceCommand(page,'Workspace save and synchronization status');const dialog=page.getByRole('dialog',{name:'Workspace save and synchronization status',exact:true}),close=dialog.getByRole('button',{name:'Close dialog',exact:true});await close.focus();await expect(close).toBeFocused();await page.keyboard.press('ArrowRight');await close.click();await expect(dialog).toHaveCount(0);expect((await read()).state.view.center).toBeCloseTo(1536,8);
  expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);for(const field of ['sequence','reference','sequenceRevision','annotations','tracks'])expect(final.state[field]).toEqual(work.state[field]);expect(posts.length).toBeGreaterThan(0);expect(posts.every(event=>event.type==='view')).toBe(true);expect(jobs).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
  await testInfo.attach('native-message-channel-success',{body:await page.screenshot({path:testInfo.outputPath('native-message-channel-success.png')}),contentType:'image/png'});
 }finally{
  if(held)await page.keyboard.up('ArrowRight');const native=await page.evaluate(()=>globalThis.__messageChannelKeyboardEvidence?.()).catch(()=>null);await testInfo.attach('native-message-channel-keyboard-evidence',{body:JSON.stringify({layout,capabilities,native,initialContact,finalContact,finalView:final?.state.view,eventTypes:posts.map(event=>event.type),jobs,errors,overflow,qualification:'Actual production App/native HTTP/native MessageChannel, only postTask shadowed before startup. Controlled SIMULATED DNA; physical original half-bond contacts and trusted held repeats. No Safari, allplatform, timing percentile, training or biological inference claim.'}),contentType:'application/json'});
 }
});
