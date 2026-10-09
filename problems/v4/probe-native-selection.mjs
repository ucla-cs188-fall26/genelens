// Correctness diagnostic ONLY. Run against an explicitly supplied isolated server.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const baseURL=process.argv[2];
if(!baseURL||!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(baseURL))throw Error('Supply isolated local base URL, e.g. http://127.0.0.1:3125');
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}),cases=[];
try{
 for(const layout of ['Studio','Immersive'])for(const strand of ['+','-']){
  const context=await browser.newContext({baseURL,viewport:{width:1440,height:1000}}),page=await context.newPage();
  const record={layout,strand,status:'setup',errors:[],scientific:[]};cases.push(record);
  page.on('pageerror',error=>record.errors.push(error.message));
  page.on('request',request=>{if(request.method()==='POST'&&/\/(optimize|train|generate)\b|\/research\/(rare|tissue|nanopore)|\/alphafold\/(jobs|similarity)/.test(new URL(request.url()).pathname))record.scientific.push(request.url());});
  try{
   const auth=await context.request.post('/api/auth/guest',{data:{}});assert.ok(auth.ok());const {user}=await auth.json();
   const created=await context.request.post('/api/workspaces',{data:{name:`Selection diagnostic ${layout} ${strand}`}});assert.ok(created.ok());let work=await created.json();
   const sequence='ACGT'.repeat(24),length=sequence.length;
   for(const [type,payload]of [['load',{genome:'custom',chrom:'selection-probe',start:0,sequence,source:'SIMULATED selection diagnostic',tracks:[]}],['view',{center:48,span:72,sceneLevel:'sequence',dockOpen:true,strand}]]){
    const response=await context.request.post(`/api/workspaces/${work.id}/events`,{data:{id:randomUUID(),revision:work.revision,type,payload}});assert.ok(response.ok());work=(await response.json()).workspace;
   }
   await page.addInitScript(({userId,owner,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+userId,JSON.stringify({workspaceId:owner}));localStorage.setItem('biolens:layout:'+userId,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{userId:user.id,owner:work.id,layout});
   await page.goto('/');const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await editor.waitFor({state:'visible'});
   assert.equal(await editor.inputValue(),sequence);await editor.focus();
   await editor.press('Control+Home');await editor.press('Shift+ArrowRight');
   const expected=(a,b)=>{const start=strand==='-'?length-b:a,end=strand==='-'?length-a:b;return `Replace bases ${start+1}–${end} (${end-start} bp)`;};
   // Trusted keyboard positive control, separate from the programmatic trial.
   const status=editor.locator('..').locator('.sequence-focus-status');
   await page.waitForFunction(({text})=>[...document.querySelectorAll('.studio-bottom-dock .sequence-focus-status')].some(node=>node.textContent===text),{text:expected(0,1)},{timeout:3000});
   record.keyboard={native:await editor.evaluate(node=>[node.selectionStart,node.selectionEnd]),canonical:await status.textContent(),expected:expected(0,1)};
   assert.deepEqual(record.keyboard.native,[0,1]);assert.equal(record.keyboard.canonical,record.keyboard.expected);
   record.programmatic=await editor.evaluate((node,expected)=>new Promise(resolve=>{
    const label=node.closest('.inline-sequence-editor').querySelector('.sequence-focus-status'),events=[],updates=[];
    const start=performance.now();let dropped=0,finished=false;
    const sample=(type,event)=>{const value={type,at:performance.now()-start,start:node.selectionStart,end:node.selectionEnd,canonical:label.textContent,...(event?{trusted:event.isTrusted,bubbles:event.bubbles,eventPhase:event.eventPhase,target:event.target===node?'observed-textarea':event.target===document?'document':event.target===window?'window':'other',currentTarget:event.currentTarget===node?'observed-textarea':event.currentTarget===document?'document':event.currentTarget===window?'window':'other'}: {})};if(events.length<100)events.push(value);else dropped++;};
    const selected=e=>sample('select',e),changed=e=>sample('selectionchange',e);
    node.addEventListener('select',selected);document.addEventListener('selectionchange',changed,true);
    const finish=outcome=>{if(finished)return;finished=true;clearTimeout(timer);observer.disconnect();node.removeEventListener('select',selected);document.removeEventListener('selectionchange',changed,true);resolve({outcome,expected,canonical:label.textContent,native:[node.selectionStart,node.selectionEnd],elapsed:performance.now()-start,events,updates,dropped});};
    const observer=new MutationObserver(()=>{if(updates.length<100)updates.push({at:performance.now()-start,canonical:label.textContent});if(label.textContent===expected)finish('synchronized-without-typing');});
    observer.observe(label,{childList:true,characterData:true,subtree:true});
    const timer=setTimeout(()=>finish(label.textContent===expected?'synchronized-without-typing':'timeout-stale-canonical-range'),2000);
    sample('before-setSelectionRange');node.setSelectionRange(4,7);sample('after-setSelectionRange');
    if(label.textContent===expected)finish('synchronized-without-typing');
   }),expected(4,7));
   // Separate synthetic compatibility control AFTER the original observer has
   // completed and removed its listeners. Never overwrite the original result.
   record.documentTargetControl=await editor.evaluate((node,expected)=>new Promise(resolve=>{
    const label=node.closest('.inline-sequence-editor').querySelector('.sequence-focus-status'),before={canonical:label.textContent,native:[node.selectionStart,node.selectionEnd]},start=performance.now();let done=false;
    const finish=outcome=>{if(done)return;done=true;clearTimeout(timer);observer.disconnect();resolve({outcome,expected,before,after:{canonical:label.textContent,native:[node.selectionStart,node.selectionEnd]},elapsed:performance.now()-start,synthetic:true,target:'document',changesNativeOffsets:false});};
    const observer=new MutationObserver(()=>{if(label.textContent===expected)finish('synchronized-after-synthetic-document-event');});observer.observe(label,{childList:true,characterData:true,subtree:true});
    const timer=setTimeout(()=>finish(label.textContent===expected?'synchronized-after-synthetic-document-event':'timeout-after-synthetic-document-event'),2000);
    document.dispatchEvent(new Event('selectionchange'));
    if(label.textContent===expected)finish('synchronized-after-synthetic-document-event');
   }),expected(4,7));
   const current=await(await context.request.get(`/api/workspaces/${work.id}`)).json();assert.equal(current.state.sequence,sequence);assert.ok(current.events.slice(work.events.length).every(event=>['view','selection','browse'].includes(event.type)));assert.deepEqual(record.scientific,[]);
   record.status='complete';
  }catch(error){record.status='incomplete';record.failure=String(error.stack||error);}
  finally{await context.close();}
 }
 console.log(JSON.stringify({schema:'biolens-native-selection-correctness/1',browser:browser.version(),baseURL,cases,scope:'Focused 96-base full-window forward/reverse selection only; real local server. Programmatic setSelectionRange is NOT a trusted user gesture, even if resulting browser events are trusted. Keyboard control uses Playwright input. No timing acceptance, no physical assistive-technology claim. Mouse, clipping, composition, app-generated caret and long-window semantics remain unverified.'},null,2));
 if(cases.some(c=>c.status!=='complete'||c.errors.length||c.programmatic?.dropped))process.exitCode=1;
}finally{await browser.close();}
