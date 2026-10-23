import {test,expect} from '@playwright/test';
import {initialState,applyAction,inverseAction,reverseComplement} from '../shared/model.js';

// Actual App/native editing with controlled serial canonical receipts. No
// acceptDraft/handler injection, live server durability or GPU-pixel claim.
for(const layout of ['studio','immersive'])for(const strand of ['+','-'])test(`${layout} ${strand}: queued local-only native edit shows exact intended context until serial ACK`,async({page},testInfo)=>{
 const suffix=layout+(strand==='+'?'plus':'minus'),user={id:'queued-context-'+suffix,name:'SIMULATED queued context',guest:false,color:'#66dfb1'};
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-queued-context',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 state.view={...state.view,strand,center:48,span:96,sceneLevel:'sequence'};
 const original=structuredClone(state),work={id:'queued-context-work-'+suffix,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},initial:structuredClone(state),state,revision:0,events:[]};
 const writes=[],errors=[];let overflow=false,releaseFirst,releaseSecond;
 const first=new Promise(resolve=>{releaseFirst=resolve;}),second=new Promise(resolve=>{releaseSecond=resolve;});
 page.on('pageerror',error=>{if(errors.length<16)errors.push(error.message.slice(0,2000));else overflow=true;});
 await page.addInitScript(({id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:layout:'+id,JSON.stringify({layout,arrangements:{studio:{dockOpen:true,tracksOpen:true},immersive:{dockOpen:true,tracksOpen:true}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{id:user.id,layout});
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){
   const raw=request.postData()||'';
   if(writes.length>=4||Buffer.byteLength(raw)>8192){overflow=true;return route.fulfill({status:413,json:{error:'Fixture write bound exceeded'}});}
   const body=JSON.parse(raw);writes.push({path,method:request.method(),body});
   if(request.method()!=='POST'||path!==`/api/workspaces/${work.id}/events`||body.type!=='edit'||writes.length>2)return route.fulfill({status:500,json:{error:'Only two deliberate native edits are allowed'}});
   const index=writes.length;expect(body.revision).toBe(work.revision);
   await (index===1?first:second);
   const event={id:body.id,type:'edit',payload:body.payload,userId:user.id,userName:user.name,revision:work.revision+1,time:index};
   event.inverse=inverseAction(work.state,event);work.state=applyAction(work.state,event);work.events.push(event);work.revision=event.revision;
   await route.fulfill({json:{workspace:structuredClone(work),event,revision:work.revision}});return;
  }
  let data=work;
  if(path==='/api/auth/me')data={user};else if(path==='/api/workspaces')data=[work];else if(path==='/api/organisms'||path.endsWith('/chromosomes'))data=[];
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};else if(path.endsWith('/models')||path.includes('/alphafold/'))data=[];
  await route.fulfill({json:data});
 });
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true}),feedback=page.locator('.edit-feedback:visible');
  await expect(editor).toBeEditable();await editor.focus();await page.keyboard.press('Control+Home');await page.keyboard.insertText('TT');
  await expect.poll(()=>writes.length).toBe(1);await expect(feedback).toContainText('Saving');
  await page.keyboard.press('Shift+ArrowLeft');await page.keyboard.press('Shift+ArrowLeft');await page.keyboard.insertText('GA');
  const displayed=reverseComplement(original.sequence),expectedDisplay='GA'+(strand==='+'?original.sequence:displayed);
  await expect(editor).toHaveValue(expectedDisplay);
  const insets=page.getByRole('region',{name:'Intended working-context preview',exact:true});
  // <section aria-label> has native region semantics. Both are actual composed
  // scene Html and conventional-track descendants, not duplicate test markup.
  await expect(insets).toHaveCount(2);
  for(const inset of await insets.all()){
   await expect(inset).toBeVisible();await expect(inset).toContainText('2 removed / 2 inserted');
   await expect(inset).toContainText(strand+' strand');await expect(inset).toContainText('not positioned on acknowledged DNA');
   await expect(inset.locator('div').filter({hasText:/^Before /})).toContainText('TT');
   await expect(inset.locator('div').filter({hasText:/^After /})).toContainText('GA');
   await expect(inset.locator('button,input,textarea,[tabindex]')).toHaveCount(0);
  }
  await expect(page.locator('.track-scroll svg [aria-label="Intended DNA edit preview"]')).toHaveCount(0);
  await expect(page.locator('span[aria-live="off"]').filter({hasText:/^Intended edit mapping unavailable:/})).toBeVisible();
  expect(writes).toHaveLength(1);expect(work.events).toHaveLength(0);expect(work.state).toEqual(original);
  expect(writes[0].body.payload).toMatchObject({start:strand==='+'?0:96,end:strand==='+'?0:96,sequence:strand==='+'?'TT':'AA'});
  releaseFirst();await expect.poll(()=>writes.length).toBe(2);expect(work.revision).toBe(1);
  expect(writes[1].body.id).not.toBe(writes[0].body.id);expect(writes[1].body.revision).toBe(1);
  expect(writes[1].body.payload).toMatchObject({start:strand==='+'?0:96,end:strand==='+'?2:98,sequence:strand==='+'?'GA':'TC'});
  releaseSecond();await expect(feedback).toContainText('Saved at revision 2');await expect(insets).toHaveCount(0);
  await feedback.getByText('Expand change',{exact:true}).click();await expect(feedback).toContainText(writes[1].body.id);
  await expect(feedback).toContainText('Before');await expect(feedback).toContainText('After');
  expect(work.events).toHaveLength(2);expect(writes).toHaveLength(2);
  expect(work.state.sequence).toBe(strand==='+'?'GA'+original.sequence:original.sequence+'TC');
  for(const key of ['genome','chrom','start','source','annotations','analyses'])expect(work.state[key]).toEqual(original[key]);
  expect(overflow).toBe(false);expect(errors).toEqual([]);
 }finally{
  releaseFirst();releaseSecond();
  await testInfo.attach('bounded-native-queued-context',{body:JSON.stringify({errors,overflow,writes,canonicalRevision:work.revision}),contentType:'application/json'});
 }
});
