import {test,expect} from '@playwright/test';
import {initialState,applyAction,inverseAction} from '../shared/model.js';

// Actual native input and App transport with controlled canonical API receipts.
// Not a live save/durability, biological, performance or physical-device proof.
for(const layout of ['studio','immersive'])for(const strand of ['+','-'])test(`${layout} ${strand}: native edit retains exact explanation through canonical acknowledgment`,async({page},testInfo)=>{
 const strandId=strand==='+'?'plus':'minus';
 const user={id:'feedback-native-'+layout+'-'+strandId,name:'SIMULATED native feedback',guest:false,color:'#66dfb1'},state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-feedback',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 state.view={...state.view,strand,center:48,span:96,sceneLevel:'sequence'};
 const original=structuredClone(state),work={id:'feedback-work-'+layout+'-'+strandId,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]},writes=[],errors=[];let overflow=false,release;
 const acknowledgment=new Promise(resolve=>{release=resolve;});
 await page.addInitScript(({id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+id,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{id:user.id,layout});
 page.on('pageerror',error=>{if(errors.length<16)errors.push(error.message.slice(0,2000));else overflow=true;});
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){
   const raw=request.postData()||'';if(writes.length>=16||Buffer.byteLength(raw)>8192){overflow=true;return route.fulfill({status:500,json:{error:'Fixture write bound exceeded.'}});}
   const body=JSON.parse(raw);writes.push({path,body});
   if(path!==`/api/workspaces/${work.id}/events`||body.type!=='edit')return route.fulfill({status:500,json:{error:'Only the explicit original edit is permitted.'}});
   expect(body.revision).toBe(work.revision);expect(typeof body.id).toBe('string');await acknowledgment;
   const event={id:body.id,type:'edit',payload:body.payload,userId:user.id,userName:user.name,revision:work.revision+1,time:1};event.inverse=inverseAction(work.state,event);
   work.state=applyAction(work.state,event);work.events.push(event);work.revision=event.revision;
   return route.fulfill({json:{workspace:structuredClone(work),event,revision:work.revision}});
  }
  let data=work;if(path==='/api/auth/me')data={user};else if(path==='/api/workspaces')data=[work];else if(path==='/api/organisms'||path.endsWith('/chromosomes'))data=[];else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};else if(path.endsWith('/models')||path.includes('/alphafold/'))data=[];
  await route.fulfill({json:data});
 });
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true}),feedback=page.locator('.edit-feedback:visible');await expect(editor).toBeVisible();await expect(editor).toBeEditable();
  await editor.focus();await page.keyboard.press('Control+Home');await page.keyboard.press('Shift+ArrowRight');await page.keyboard.type('T');
  await expect.poll(()=>writes.length).toBe(1);await expect(feedback).toContainText('Saving');await expect(feedback).toContainText(strand+' display');
  const scenePreview=page.locator('span[aria-live="off"]').filter({hasText:/^Intended substitution/});
  await expect(scenePreview).toBeVisible();await expect(scenePreview).toContainText('preview only; source measurements unchanged.');
  const payload=writes[0].body.payload,coordinate=strand==='+'?0:95;
  expect(payload.start).toBe(coordinate);expect(payload.end).toBe(coordinate+1);expect(payload.sequence).toBe(strand==='+'?'T':'A');
  release();await expect(feedback).toContainText('Saved at revision 1');await expect(feedback).toContainText('Replace working base');
  await expect(scenePreview).toHaveCount(0);
  await feedback.getByText('Expand change',{exact:true}).click();await expect(feedback).toContainText('Before');await expect(feedback).toContainText('After');await expect(feedback).toContainText(writes[0].body.id);
  await feedback.getByRole('button',{name:'Dismiss edit explanation',exact:true}).click();await expect(feedback).toHaveCount(0);
  expect(writes).toHaveLength(1);expect(work.events).toHaveLength(1);expect(work.state.sequence).toBe(original.sequence.slice(0,coordinate)+payload.sequence+original.sequence.slice(coordinate+1));
  for(const key of ['genome','chrom','start','source','annotations','analyses'])expect(work.state[key]).toEqual(original[key]);
  expect(overflow).toBe(false);expect(errors).toEqual([]);
 }finally{release();await testInfo.attach('bounded-native-edit-diagnostics',{body:JSON.stringify({errors,overflow,writes:writes.map(({path,body})=>({path,type:body.type,operationId:body.id}))}),contentType:'application/json'});}
});
