import {test,expect} from '@playwright/test';
import {initialState,applyAction,reverseComplement} from '../shared/model.js';

// Independent readonly native geometry. Deliberately records obstruction as
// evidence, not a presumption that a modal necessarily hides the textarea.
function nativeTarget(node,target){
 const doc=node.ownerDocument,box=node.getBoundingClientRect(),style=doc.defaultView.getComputedStyle(node);
 const content={left:box.left+node.clientLeft+parseFloat(style.paddingLeft),right:box.left+node.clientLeft+node.clientWidth-parseFloat(style.paddingRight),top:box.top+node.clientTop+parseFloat(style.paddingTop),bottom:box.top+node.clientTop+node.clientHeight-parseFloat(style.paddingBottom)};
 const result={target,found:false,scrollTop:node.scrollTop,start:node.selectionStart,end:node.selectionEnd,focused:doc.activeElement===node,content,reads:0,caret:null,reason:null,hitOwner:null};
 const sample=(x,y)=>{
  if(++result.reads>80)throw Error('readonly-probe-budget');
  const hit=doc.caretPositionFromPoint?.(x,y),rect=hit?.getClientRect?.();
  if(hit?.offsetNode!==node||!rect){result.hitOwner={tag:hit?.offsetNode?.nodeName??null,element:doc.elementFromPoint(x,y)?.tagName??null};throw Error('native-caret-not-textarea');}
  return {offset:hit.offset,x,y,nodeIsTextarea:true,rect:{left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:rect.width,height:rect.height}};
 };
 try{
  let low=content.top+1,high=content.bottom-1,row=null;
  for(let index=0;index<16;index++){
   const y=(low+high)/2,left=sample(content.left+1,y),right=sample(content.right-1,y);
   if(left.offset>right.offset)throw Error('nonmonotonic-native-row');
   if(target<left.offset)high=y;else if(target>right.offset)low=y;else{row={y,left,right};break;}
  }
  if(!row)throw Error('target-not-in-visible-rows');
  let caret=[row.left,row.right].find(hit=>hit.offset===target),left=content.left+1,right=content.right-1;
  for(let index=0;!caret&&index<24;index++){
   const x=(left+right)/2,hit=sample(x,row.y);
   if(hit.offset===target)caret=hit;else if(hit.offset<target)left=x;else right=x;
  }
  if(!caret)throw Error('exact-native-target-not-found');
  result.caret=caret;result.found=caret.rect.top>=content.top&&caret.rect.bottom<=content.bottom;
 }catch(error){result.reason=error.message;}
 return result;
}

for(const layout of ['studio','immersive'])for(const strand of ['+','-'])test(`${layout} ${strand}: scene-control modal pan reveals current native target after deliberate close`,async({page},testInfo)=>{
 const suffix=layout+(strand==='+'?'plus':'minus'),user={id:'modal-follow-'+suffix,name:'SIMULATED modal follow',guest:false,color:'#66dfb1'};
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-modal-follow',start:0,sequence:'ACGT'.repeat(25000),source:'SIMULATED',tracks:[]}});
 state.view={...state.view,strand,center:50000,span:96,sceneLevel:'sequence',camera:null,rotation:0};
 const baseline=structuredClone(state),work={id:'modal-follow-work-'+suffix,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},initial:structuredClone(state),state,revision:0,events:[]};
 const posts=[],phases=[],probes=[],errors=[];let overflow=false;
 const add=(list,value,limit)=>{if(list.length>=limit)overflow=true;else list.push(value);};
 page.on('pageerror',error=>add(errors,error.message.slice(0,2000),16));
 await page.addInitScript(({id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+id,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{id:user.id,layout});
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){
   const raw=request.postData()||'';if(posts.length>=4||Buffer.byteLength(raw)>8192){overflow=true;return route.fulfill({status:413,json:{error:'Fixture mutation bound exceeded'}});}
   const body=JSON.parse(raw);add(posts,{path,body},4);
   if(request.method()!=='POST'||path!==`/api/workspaces/${work.id}/events`||body.type!=='view')return route.fulfill({status:500,json:{error:'Only explicit native scene-control view action is allowed'}});
   const event={id:body.id,type:'view',payload:body.payload,userId:user.id,userName:user.name,revision:work.revision+1,time:work.revision+1};work.state=applyAction(work.state,event);work.events.push(event);work.revision=event.revision;
   return route.fulfill({json:{workspace:structuredClone(work),event,revision:work.revision}});
  }
  let data=work;if(path==='/api/auth/me')data={user};else if(path==='/api/workspaces')data=[work];else if(path==='/api/organisms'||path.endsWith('/chromosomes'))data=[];
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};else if(path.endsWith('/models')||path.includes('/alphafold/'))data=[];
  await route.fulfill({json:data});
 });
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true}),scene=page.getByRole('region',{name:'3D genome viewport',exact:true});
  await expect(editor).toBeEditable();expect((await editor.inputValue()).length).toBe(100000);await editor.focus();await page.keyboard.press('Control+End');
  await expect.poll(()=>editor.evaluate(node=>node.selectionStart)).toBe(100000);await scene.focus();
  const snapshot=()=>editor.evaluate(node=>({start:node.selectionStart,end:node.selectionEnd,direction:node.selectionDirection,scrollTop:node.scrollTop,length:node.value.length}));
  const before=await snapshot(),range=page.getByRole('region',{name:'Direct DNA editing',exact:true}).locator('.sequence-focus-status'),rangeText=await range.innerText();
  expect((await editor.evaluate(nativeTarget,50000)).found).toBe(false);
  async function openPan(){
   await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(palette).toBeVisible();
   await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill('Pan right');await palette.getByRole('button',{name:'Pan right',exact:true}).click();
   const dialog=page.getByRole('dialog',{name:'Scene controls',exact:true});await expect(dialog).toBeVisible();await expect(dialog.getByRole('button',{name:'Pan right',exact:true})).toBeFocused();return dialog;
  }
  // Control: mere modal arrival/close does not move camera or claim an edit.
  let dialog=await openPan();add(phases,{phase:'modal-open-no-pan',snapshot:await snapshot(),probe:await editor.evaluate(nativeTarget,50000)},8);
  expect(posts).toHaveLength(0);await expect(editor).not.toBeFocused();await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(dialog).toHaveCount(0);
  expect(await snapshot()).toEqual(before);await expect(range).toHaveText(rangeText);
  dialog=await openPan();await dialog.getByRole('button',{name:'Pan right',exact:true}).click();await expect.poll(()=>posts.length).toBe(1);
  expect(work.state.view.center).toBeCloseTo(50028.8,6);expect(work.state.view.span).toBe(96);expect(work.state.view.strand).toBe(strand);
  const target=Math.floor(strand==='-'?100000-work.state.view.center:work.state.view.center);
  const during=await editor.evaluate(nativeTarget,target);add(phases,{phase:'modal-open-after-pan',target,snapshot:await snapshot(),probe:during},8);
  await expect(dialog).toBeVisible();await expect(editor).not.toBeFocused();expect(await editor.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([before.start,before.end]);
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(dialog).toHaveCount(0);
  await expect.poll(async()=>{const result=await editor.evaluate(nativeTarget,target);add(probes,result,32);return result.found;}).toBe(true);
  const after=await snapshot();add(phases,{phase:'modal-closed-current-native-target',target,snapshot:after},8);
  expect(probes.at(-1).caret.offset).toBe(target);expect(probes.at(-1).caret.nodeIsTextarea).toBe(true);expect(probes.at(-1).reads).toBeLessThanOrEqual(80);
  await expect(editor).not.toBeFocused();expect({...after,scrollTop:before.scrollTop}).toEqual(before);await expect(range).toHaveText(rangeText);
  expect(await editor.inputValue()).toBe(strand==='-'?reverseComplement(baseline.sequence):baseline.sequence);
  expect(posts).toHaveLength(1);expect(work.events).toHaveLength(1);expect(work.events[0].type).toBe('view');expect({...work.state,view:baseline.view}).toEqual(baseline);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{
  const report={schema:'biolens-native-modal-follow/1',layout,strand,posts,phases,probes,errors,overflow,scope:'Native App command/control clicks with controlled view ACK only; records actual occlusion, does not assume it. No product helper or injected picks/input/scroll; not live durability, IME, broad device or latency proof.'};
  const encoded=JSON.stringify(report);expect(Buffer.byteLength(encoded)).toBeLessThan(256*1024);await testInfo.attach('native-modal-follow-evidence',{body:encoded,contentType:'application/json'});
 }
});
