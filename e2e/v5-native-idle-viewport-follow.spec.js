import {test,expect} from '@playwright/test';
import {initialState,applyAction,reverseComplement} from '../shared/model.js';

// Independent, READ-ONLY browser geometry reader: never imports the reveal
// helper, changes scroll, moves selection, focuses or injects an editor event.
function readNativeTarget(node,target){
 const doc=node.ownerDocument,box=node.getBoundingClientRect(),style=doc.defaultView.getComputedStyle(node);
 const content={left:box.left+node.clientLeft+parseFloat(style.paddingLeft),right:box.left+node.clientLeft+node.clientWidth-parseFloat(style.paddingRight),top:box.top+node.clientTop+parseFloat(style.paddingTop),bottom:box.top+node.clientTop+node.clientHeight-parseFloat(style.paddingBottom)};
 let reads=0;
 const result={found:false,target,scrollTop:node.scrollTop,selection:{start:node.selectionStart,end:node.selectionEnd},focused:doc.activeElement===node,content,reads:0,caret:null,reason:null};
 const hit=(x,y)=>{
  if(++reads>80)throw Error('readonly-probe-budget');
  const position=doc.caretPositionFromPoint?.(x,y),rect=position?.getClientRect?.();
  if(position?.offsetNode!==node||!Number.isInteger(position.offset)||!rect)throw Error('native-caret-unavailable');
  return {offset:position.offset,nodeIsTextarea:true,x,y,rect:{left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:rect.width,height:rect.height}};
 };
 try{
  let top=content.top+1,bottom=content.bottom-1,row=null;
  for(let index=0;index<16;index++){
   const y=(top+bottom)/2,left=hit(content.left+1,y),right=hit(content.right-1,y);
   if(left.offset>right.offset)throw Error('nonmonotonic-native-row');
   if(target<left.offset)bottom=y;else if(target>right.offset)top=y;else{row={y,left,right};break;}
  }
  if(!row)throw Error('target-not-in-visible-rows');
  let caret=[row.left,row.right].find(item=>item.offset===target),left=content.left+1,right=content.right-1;
  for(let index=0;!caret&&index<24;index++){
   const x=(left+right)/2,sample=hit(x,row.y);
   if(sample.offset===target)caret=sample;else if(sample.offset<target)left=x;else right=x;
  }
  if(!caret)throw Error('exact-native-target-not-found');
  result.caret=caret;result.found=caret.rect.top>=content.top&&caret.rect.bottom<=content.bottom;
 }catch(error){result.reason=error.message;}
 result.reads=reads;return result;
}

for(const layout of ['studio','immersive'])for(const strand of ['+','-'])test(`${layout} ${strand}: idle camera reveals native50000 without changing focused owner or DNA selection`,async({page},testInfo)=>{
 const suffix=layout+(strand==='+'?'plus':'minus'),user={id:'idle-follow-'+suffix,name:'SIMULATED idle native follow',guest:false,color:'#66dfb1'};
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-idle-follow',start:0,sequence:'ACGT'.repeat(25000),source:'SIMULATED',tracks:[]}});
 state.view={...state.view,strand,center:50000,span:96,sceneLevel:'sequence',camera:null,rotation:0};
 const baseline=structuredClone(state),work={id:'idle-follow-work-'+suffix,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},initial:structuredClone(state),state,revision:0,events:[]};
 const posts=[],errors=[],probes=[],phases=[];let overflow=false;
 const bounded=(array,value,limit)=>{if(array.length>=limit)overflow=true;else array.push(value);};
 page.on('pageerror',error=>bounded(errors,error.message.slice(0,2000),16));
 await page.addInitScript(({id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+id,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{id:user.id,layout});
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){
   const raw=request.postData()||'';
   if(posts.length>=8||Buffer.byteLength(raw)>8192){overflow=true;return route.fulfill({status:413,json:{error:'Fixture mutation bound exceeded'}});}
   const body=JSON.parse(raw);bounded(posts,{path,body},8);
   if(request.method()!=='POST'||path!==`/api/workspaces/${work.id}/events`||body.type!=='view')return route.fulfill({status:500,json:{error:'Only deliberately requested camera view events are allowed'}});
   const event={id:body.id,type:'view',payload:body.payload,userId:user.id,userName:user.name,revision:work.revision+1,time:work.revision+1};
   work.state=applyAction(work.state,event);work.events.push(event);work.revision=event.revision;
   return route.fulfill({json:{workspace:structuredClone(work),event,revision:work.revision}});
  }
  let data=work;
  if(path==='/api/auth/me')data={user};else if(path==='/api/workspaces')data=[work];else if(path==='/api/organisms'||path.endsWith('/chromosomes'))data=[];
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};else if(path.endsWith('/models')||path.includes('/alphafold/'))data=[];
  await route.fulfill({json:data});
 });
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true}),scene=page.getByRole('region',{name:'3D genome viewport',exact:true});
  await expect(editor).toBeEditable();await expect(scene.locator('canvas')).toBeVisible();expect((await editor.inputValue()).length).toBe(100000);
  // Trusted native navigation creates a genuinely distant viewport. Explicit
  // test focus is setup, not a product reveal or synthetic input delivery.
  await editor.focus();await page.keyboard.press('Control+End');
  await expect.poll(()=>editor.evaluate(node=>node.selectionStart)).toBe(100000);
  await scene.focus();await expect(scene).toBeFocused();await expect(editor).not.toBeFocused();
  const before=await editor.evaluate(node=>({start:node.selectionStart,end:node.selectionEnd,direction:node.selectionDirection,scrollTop:node.scrollTop,valueLength:node.value.length}));
  const targetText=page.getByRole('region',{name:'Direct DNA editing',exact:true}).locator('.sequence-focus-status'),beforeRange=await targetText.innerText();
  const beforeProbe=await editor.evaluate(readNativeTarget,50000);bounded(phases,{phase:'native-bottom-before-camera',before,beforeRange,probe:beforeProbe},8);
  expect(beforeProbe.found).toBe(false);expect(before.scrollTop).toBeGreaterThan(0);expect(posts).toHaveLength(0);
  // Real scene-local key commands use actual projected-axis direction. One
  // right and one left return to canonical50000 on either displayed strand.
  await page.keyboard.press('ArrowRight');await expect.poll(()=>posts.length).toBe(1);
  expect(Math.abs(work.state.view.center-50000)).toBeCloseTo(9.6,5);expect(work.state.view.span).toBe(96);
  await page.keyboard.press('ArrowLeft');await expect.poll(()=>posts.length).toBe(2);
  expect(work.state.view.center).toBeCloseTo(50000,6);
  await expect.poll(async()=>{const observation=await editor.evaluate(readNativeTarget,50000);bounded(probes,observation,32);return observation.found;}).toBe(true);
  const visible=probes.at(-1);expect(visible.caret.offset).toBe(50000);expect(visible.caret.nodeIsTextarea).toBe(true);expect(visible.focused).toBe(false);expect(visible.reads).toBeLessThanOrEqual(80);
  await expect(scene).toBeFocused();await expect(editor).not.toBeFocused();
  const after=await editor.evaluate(node=>({start:node.selectionStart,end:node.selectionEnd,direction:node.selectionDirection,scrollTop:node.scrollTop,valueLength:node.value.length}));
  expect({...after,scrollTop:before.scrollTop}).toEqual(before);expect(after.scrollTop).not.toBe(before.scrollTop);await expect(targetText).toHaveText(beforeRange);
  expect(await editor.inputValue()).toBe(strand==='-'?reverseComplement(baseline.sequence):baseline.sequence);
  bounded(phases,{phase:'camera-native-target-visible',after,probe:visible},8);
  // Actual wheel after completion must remain user-owned rather than replaying
  // the consumed camera request. This is NOT a pendingRAF race/IME claim.
  const box=await editor.boundingBox();expect(box).toBeTruthy();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.wheel(0,600);
  await expect.poll(()=>editor.evaluate(node=>node.scrollTop)).not.toBe(after.scrollTop);
  const settled=await editor.evaluate(async node=>{
   const offsets=[];let stable=0,prior=node.scrollTop;
   for(let index=0;index<120;index++){await new Promise(resolve=>requestAnimationFrame(resolve));const next=node.scrollTop;offsets.push(next);stable=next===prior?stable+1:0;prior=next;if(stable===3)return {settled:true,scrollTop:next,offsets};}
   return {settled:false,scrollTop:node.scrollTop,offsets};
  });
  bounded(phases,{phase:'native-wheel-owned',...settled},8);expect(settled.settled).toBe(true);expect(settled.scrollTop).not.toBe(after.scrollTop);
  await expect(scene).toBeFocused();expect(await editor.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([before.start,before.end]);await expect(targetText).toHaveText(beforeRange);
  expect(await editor.inputValue()).toBe(strand==='-'?reverseComplement(baseline.sequence):baseline.sequence);
  expect(work.events).toHaveLength(2);expect(work.events.every(event=>event.type==='view')).toBe(true);expect({...work.state,view:baseline.view}).toEqual(baseline);
  expect(posts.every(post=>post.path===`/api/workspaces/${work.id}/events`&&post.body.type==='view')).toBe(true);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{
  const report={schema:'biolens-native-idle-follow/1',layout,strand,phases,probes,posts,errors,overflow,scope:'Real App/native keyboard and wheel; controlled view GET/ACK fixture. Readonly native caret geometry, no product helper. No trusted IME, pendingRAF-race, live durability, broad platform or latency claim.'};
  const encoded=JSON.stringify(report);expect(Buffer.byteLength(encoded)).toBeLessThan(256*1024);await testInfo.attach('native-idle-follow-evidence',{body:encoded,contentType:'application/json'});
 }
});
