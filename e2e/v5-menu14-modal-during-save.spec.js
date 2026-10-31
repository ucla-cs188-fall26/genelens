import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
for(const layout of ['studio','immersive'])test(`${layout}: an actual modal retains focus and its draft while an ordinary DNA save acknowledgment arrives`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED MENU14 modal during ordinary save'}}));
 const sequence='ACGT'.repeat(24),intended='T'+sequence.slice(1);
 for(const [type,payload]of [['load',{genome:'custom',chrom:'SIMULATED-modal-save',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:48,span:96,sceneLevel:'sequence',dockOpen:true}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{actor:user.id,id:work.id,layout});
 // Original compact-recovery fault boundary: disconnected live channel, not a
 // fabricated sync/actor. Only the genuine HTTP ACK may confirm this save.
 let disconnectedSockets=0;await page.routeWebSocket('**/*',socket=>{disconnectedSockets++;socket.onMessage(()=>{});});
 const release=deferred(),committed=deferred(),delivered=deferred(),attempts=[],errors=[],jobs=[],births=[];let claimed=false,ackDelivered=false,heldRefreshes=0,serverAccepted;
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()!=='POST')return;const path=new URL(request.url()).pathname;if(path==='/api/workspaces')births.push(path);if(/\/optimize\/|\/research\/|\/train$|\/generate$|\/alphafold\/(jobs|similarity)$/.test(path))jobs.push(path);});
 await page.route(url=>url.pathname===`/api/workspaces/${work.id}`,async route=>{if(route.request().method()==='GET'&&claimed&&!ackDelivered){heldRefreshes++;await release.promise;}await route.continue();});
 await page.route(`**/api/workspaces/${work.id}/events`,async route=>{
  const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();attempts.push(body);
  if(claimed)return route.continue();claimed=true;
  const response=await route.fetch();expect(response.ok(),await response.text()).toBeTruthy();serverAccepted=await json(await page.request.get(`/api/workspaces/${work.id}`));committed.resolve();
  await release.promise;await route.fulfill({response});ackDelivered=true;delivered.resolve();
 });
 let canvas;const raw='>SIMULATED-unsubmitted-modal-draft\nACGTAC';
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const view=page.locator('.scene canvas').first();await expect(view).toHaveAttribute('data-interaction-ready','true');canvas=await view.elementHandle();
  const baseline=await json(await page.request.get(`/api/workspaces/${work.id}`)),dock=page.locator('.studio-bottom-dock'),editor=dock.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(editor).toHaveValue(sequence);
  await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press('T');await committed.promise;
  expect(attempts).toHaveLength(1);expect(serverAccepted.state.sequence).toBe(intended);await expect(dock).toContainText('Saving edits');await expect(page.locator('.save-state')).not.toContainText('all changes saved');
  await invokeWorkspaceCommand(page,'New DNA workspace');const modal=page.getByRole('dialog',{name:'Create a DNA sequence',exact:true}),field=modal.getByRole('textbox',{name:'New DNA sequence',exact:true});await expect(modal).toBeVisible();await field.fill(raw);await expect(field).toBeFocused();await expect(field).toHaveValue(raw);
  const beforeDelivery={modalVisible:await modal.isVisible(),draft:await field.inputValue(),focused:await field.evaluate(node=>node.ownerDocument.activeElement===node),saving:await dock.innerText()};await testInfo.attach('modal-before-original-save-ack',{body:JSON.stringify(beforeDelivery),contentType:'application/json'});
  release.resolve();await delivered.promise;await expect(dock).not.toContainText('Saving edits');await expect(modal).toBeVisible();await expect(field).toHaveValue(raw);await expect(field).toBeFocused();
  const final=await json(await page.request.get(`/api/workspaces/${work.id}`)),edits=final.events.filter(event=>event.type==='edit'),newEvents=final.events.slice(baseline.events.length);
  await testInfo.attach('modal-after-original-save-ack',{body:await page.screenshot({path:testInfo.outputPath('modal-after-original-save-ack.png')}),contentType:'image/png'});
  await testInfo.attach('ordinary-save-modal-receipt',{body:JSON.stringify({layout,scope:'Real guest/server edit and original unchanged HTTP acknowledgment; deliberately disconnected live channel; no simulated ACK/role/modal.',disconnectedSockets,heldRefreshes,attempts,ackDelivered,newEvents,modalDraft:await field.inputValue(),focused:await field.evaluate(node=>node.ownerDocument.activeElement===node),errors,jobs,births}),contentType:'application/json'});
  expect(edits).toHaveLength(1);expect(edits[0]).toMatchObject({id:attempts[0].id,userId:user.id,payload:attempts[0].payload});expect(attempts).toHaveLength(1);expect(final.state.sequence).toBe(intended);for(const key of ['reference','annotations','tracks','analyses','researchRuns'])expect(final.state[key]).toEqual(baseline.state[key]);expect(await view.evaluate((node,original)=>node===original&&node.isConnected,canvas)).toBe(true);expect(jobs).toEqual([]);expect(births).toEqual([]);expect(errors).toEqual([]);expect(disconnectedSockets).toBeGreaterThan(0);
  await modal.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(modal).toHaveCount(0);await expect(editor).toHaveValue(intended);
 }finally{release.resolve();await canvas?.dispose();}
});
