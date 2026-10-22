import {test,expect} from '@playwright/test';
import {initialState,applyAction,inverseAction,reverseComplement} from '../shared/model.js';

// Controlled API, real App and trusted native deletion. Not a platform-wide
// word-boundary definition, performance sample or live durability claim.
for(const layout of ['studio','immersive'])for(const strand of ['+','-'])test(`${layout} ${strand}: native word deletion crosses the old window but waits for explicit review`,async({page},testInfo)=>{
 const suffix=layout+(strand==='+'?'plus':'minus'),user={id:'native-context-'+suffix,name:'SIMULATED native context',guest:false,color:'#66dfb1'};
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-native-context',start:0,sequence:'ACGT'.repeat(25000),source:'SIMULATED',tracks:[]}});
 state.view={...state.view,strand,center:50050,span:96,sceneLevel:'sequence'};
 const original=state.sequence,work={id:'native-context-work-'+suffix,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]};
 const writes=[],errors=[];let overflow=false,observed=null;
 await page.addInitScript(({id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:layout:'+id,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{id:user.id,layout});
 page.on('pageerror',error=>{if(errors.length<16)errors.push(error.message.slice(0,2000));else overflow=true;});
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){
   const raw=request.postData()||'';
   if(writes.length>=4||Buffer.byteLength(raw)>8192){overflow=true;return route.fulfill({status:500,json:{error:'Fixture write bound exceeded.'}});}
   const body=JSON.parse(raw);writes.push({path,body});
   if(path!==`/api/workspaces/${work.id}/events`||body.type!=='edit')return route.fulfill({status:500,json:{error:'Only the explicit reviewed edit is allowed.'}});
   const event={id:body.id,type:'edit',payload:body.payload,userId:user.id,userName:user.name,revision:work.revision+1,time:1};
   event.inverse=inverseAction(work.state,event);work.state=applyAction(work.state,event);work.events.push(event);work.revision=event.revision;
   return route.fulfill({json:{workspace:structuredClone(work),event,revision:work.revision}});
  }
  let data=work;
  if(path==='/api/auth/me')data={user};else if(path==='/api/workspaces')data=[work];else if(path==='/api/organisms'||path.endsWith('/chromosomes'))data=[];
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};else if(path.endsWith('/models')||path.includes('/alphafold/'))data=[];
  await route.fulfill({json:data});
 });
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  await expect(editor).toBeEditable();expect((await editor.inputValue()).length).toBe(100000);
  await editor.focus();
  await editor.evaluate(node=>{
   window.nativeContextEvidence={before:null,after:null,count:0};
   node.addEventListener('beforeinput',event=>{window.nativeContextEvidence.before={trusted:event.isTrusted,type:event.inputType,start:node.selectionStart,end:node.selectionEnd,length:node.value.length};},{once:true,capture:true});
   node.addEventListener('input',event=>{window.nativeContextEvidence.count++;window.nativeContextEvidence.after={trusted:event.isTrusted,type:event.inputType,start:node.selectionStart,end:node.selectionEnd,value:node.value};},{once:true,capture:true});
   node.setSelectionRange(50050,50050);
  });
  await page.keyboard.press('Control+Backspace');
  observed=await page.evaluate(()=>window.nativeContextEvidence);
  expect(observed.before).toEqual({trusted:true,type:'deleteWordBackward',start:50050,end:50050,length:100000});
  expect(observed.count).toBe(1);expect(observed.after.trusted).toBe(true);expect(observed.after.type).toBe('deleteWordBackward');
  const displayed=strand==='-'?reverseComplement(original):original,start=observed.after.start,end=50050;
  expect(observed.after.end).toBe(start);expect(end-start).toBeGreaterThan(200);
  expect(observed.after.value).toBe(displayed.slice(0,start)+displayed.slice(end));
  const apply=page.getByRole('button',{name:'Apply bulk edit',exact:true});await expect(apply).toBeVisible();
  expect(writes).toHaveLength(0);await expect(page.getByRole('textbox',{name:'Reviewed replacement DNA',exact:true})).toHaveValue('');
  await apply.click();await expect.poll(()=>writes.length).toBe(1);
  const payload=writes[0].body.payload,expected=strand==='-'?{start:100000-end,end:100000-start}:{start,end};
  expect(payload.start).toBe(expected.start);expect(payload.end).toBe(expected.end);expect(payload.sequence).toBe('');
  await expect(page.locator('.edit-feedback:visible')).toContainText('Saved at revision 1');
  expect(work.events).toHaveLength(1);expect(work.state.sequence).toBe(original.slice(0,expected.start)+original.slice(expected.end));
  expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{
  const summary=observed?{before:observed.before,after:observed.after&&{trusted:observed.after.trusted,type:observed.after.type,start:observed.after.start,end:observed.after.end,length:observed.after.value.length},count:observed.count}:null;
  await testInfo.attach('bounded-full-context-native-evidence',{body:JSON.stringify({observed:summary,errors,overflow,writes:writes.map(({path,body})=>({path,type:body.type,payload:body.payload}))}),contentType:'application/json'});
 }
});
