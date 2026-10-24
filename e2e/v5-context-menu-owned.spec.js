import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

const terminalLedgers=new WeakMap(),terminalFocusLedgers=new WeakMap();
test.afterEach(async({page},testInfo)=>{
 const read=terminalLedgers.get(page);
 if(read)await testInfo.attach('context-terminal-ledger',{body:JSON.stringify(read()),contentType:'application/json'});
 const geometry=await page.evaluate(()=>({viewport:{width:innerWidth,height:innerHeight},elements:['.studio-app','.topbar','.studio-modebar','.app-body','.browser-card','.scene','.scene canvas'].map(selector=>{const node=document.querySelector(selector);if(!node)return {selector,missing:true};const rect=node.getBoundingClientRect(),style=getComputedStyle(node);return {selector,x:rect.x,y:rect.y,width:rect.width,height:rect.height,display:style.display,position:style.position,minHeight:style.minHeight,flex:style.flex,boxSizing:style.boxSizing,padding:style.padding};})})).catch(()=>({unavailable:true}));
 await testInfo.attach('context-terminal-geometry',{body:JSON.stringify(geometry),contentType:'application/json'});
 const focus=terminalFocusLedgers.get(page)||await page.evaluate(()=>{const trace=window.__biolensContextFocusTrace;if(!trace)return null;trace.stop();return {records:trace.records,nodes:trace.nodes(),overflow:trace.overflow};}).catch(()=>({unavailable:true}));
 if(focus){await testInfo.attach('context-native-focus-flow',{body:JSON.stringify(focus),contentType:'application/json'});if(!focus.unavailable)expect(focus.overflow,'bounded passive focus-flow capture must not truncate silently').toBe(false);}
});

async function observeNativeTab(page){
 await page.evaluate(()=>{
  const records=[],bindings=[],observed=new Set();let overflow=false;
  const describe=node=>{if(!node)return null;if(!observed.has(node)){if(observed.size>=16)overflow=true;else observed.add(node);}const path=[];for(let current=node;current&&path.length<5;current=current.parentElement)path.push({tag:current.tagName||null,role:current.getAttribute?.('role')||null,id:(current.id||'').slice(0,80),class:(current.getAttribute?.('class')||'').slice(0,160)});const style=node.nodeType===1?getComputedStyle(node):null,box=node.getBoundingClientRect?.(),root=node.getRootNode?.(),active=root?.activeElement;return {tag:node.tagName||null,role:node.getAttribute?.('role')||null,label:(node.getAttribute?.('aria-label')||'').slice(0,100),id:(node.id||'').slice(0,80),connected:!!node.isConnected,tabIndex:node.tabIndex??null,path,closestRole:node.closest?.('[role]')?.getAttribute('role')||null,display:style?.display||null,visibility:style?.visibility||null,rect:box?{x:box.x,y:box.y,width:box.width,height:box.height}:null,rootActive:active?{tag:active.tagName||null,id:(active.id||'').slice(0,80),role:active.getAttribute?.('role')||null}:null};};
  const add=value=>{if(records.length>=64)overflow=true;else records.push(value);};
  const mark=marker=>add({marker,active:describe(document.activeElement),hasFocus:document.hasFocus(),time:performance.now()});
  for(const type of ['keydown','keyup','focusin','focusout'])for(const capture of [true,false]){const listener=event=>add({type,capture,key:['Tab','ContextMenu','F10','Escape'].includes(event.key)?event.key:event.key?'other':null,shift:!!event.shiftKey,trusted:event.isTrusted,defaultPrevented:event.defaultPrevented,target:describe(event.target),related:describe(event.relatedTarget),active:describe(document.activeElement),hasFocus:document.hasFocus(),time:performance.now()});document.addEventListener(type,listener,capture);bindings.push([type,listener,capture]);}
  window.__biolensContextFocusTrace={records,get overflow(){return overflow;},nodes:()=>[...observed].map(describe),mark,stop(){for(const [type,listener,capture]of bindings)document.removeEventListener(type,listener,capture);}};
 });
}

// Prospective actual-App F proof. No runner or App adapter is included here.
async function fixture(page,layout){
 const user={id:'SIMULATED-context-'+layout,name:'SIMULATED context actor',guest:false};
 let state=applyAction(initialState(),{id:'SIMULATED-load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-context',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED'}});
 state=applyAction(state,{id:'SIMULATED-selection',type:'selection',payload:{start:100,end:108,name:'SIMULATED retained selection'}});
 state=applyAction(state,{id:'SIMULATED-view',type:'view',payload:{center:120,span:200,sceneLevel:'sequence',dockOpen:false,camera:null,strand:'+'}});
 const work={id:'SIMULATED-context-'+layout,name:'SIMULATED context fixture',owner:user.id,members:[user.id],roles:{[user.id]:'owner'},initial:structuredClone(state),state:structuredClone(state),revision:0,events:[]},original=structuredClone(work),writes=[],errors=[],unknown=[],reads=[];let overflow=false;
 const keep=(list,value)=>{if(list.length>=64)overflow=true;else list.push(value);};
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 terminalLedgers.set(page,()=>({layout,writes,errors,unknown,reads,overflow}));
 page.on('pageerror',error=>keep(errors,{message:error.message.slice(0,2000),stack:error.stack?.slice(0,4000)}));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){const raw=request.postData()||'';if(Buffer.byteLength(raw)>8192)overflow=true;keep(writes,{method:request.method(),path,body:raw.slice(0,8192)});return route.fulfill({status:400,json:{error:'Context opening, focus and annotation preparation authorize no mutation.'}});}
  keep(reads,path);let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared context fixture read'}});}
  return route.fulfill({json:value});
 });
 return {work,original,writes,errors,unknown,reads,viewer(){work.owner='SIMULATED-other-owner';work.roles[user.id]='viewer';},async ledger(testInfo){expect(work.state).toEqual(original.state);expect(work.initial).toEqual(original.initial);expect(work.events).toEqual([]);expect(work.revision).toBe(0);expect(writes).toEqual([]);expect(errors).toEqual([]);expect(unknown).toEqual([]);expect(overflow).toBe(false);await testInfo.attach('bounded-context-ledger',{body:JSON.stringify({writes,errors,unknown,reads,overflow}),contentType:'application/json'});}};
}
const menuFor=page=>page.getByRole('menu',{name:'Viewport context menu',exact:true});
async function openKeyboard(page,key='Shift+F10'){
 const region=page.getByRole('region',{name:'3D genome viewport',exact:true});await region.focus();await page.keyboard.press(key);const menu=menuFor(page);await expect(menu).toBeVisible();await expect(menu.getByRole('menuitem',{name:'Frame opened DNA',exact:false})).toBeFocused();return {menu,region};
}
async function contained(menu,page){
 const box=await menu.boundingBox(),viewport=page.viewportSize();expect(box).not.toBeNull();expect(box.x).toBeGreaterThanOrEqual(0);expect(box.y).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(viewport.width+1);expect(box.y+box.height).toBeLessThanOrEqual(viewport.height+1);
}
for(const layout of ['studio','immersive'])test(`${layout}: owned viewport menu preserves real keyboard pointer availability and preparation handoffs`,async({page},testInfo)=>{
 await page.setViewportSize({width:1440,height:1000});const f=await fixture(page,layout);
 await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 let {menu,region}=await openKeyboard(page);await contained(menu,page);await page.keyboard.press('ArrowDown');await expect(menu.getByRole('menuitem',{name:'Select bases',exact:true})).toBeFocused();await page.keyboard.press('End');await expect(menu.getByRole('menuitem',{name:'Find gene or location',exact:false})).toBeFocused();await page.keyboard.press('Home');await expect(menu.getByRole('menuitem',{name:'Close context menu',exact:true})).toBeFocused();
 // Explicitly a synthetic DOM composition-guard probe, NOT native IME proof.
 const composing=await menu.evaluate(node=>{const target=node.ownerDocument.activeElement,event=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,isComposing:true});target.dispatchEvent(event);return {trusted:event.isTrusted,prevented:event.defaultPrevented};});expect(composing).toEqual({trusted:false,prevented:false});await expect(menu).toBeVisible();
 await page.keyboard.press('Escape');await expect(menu).toHaveCount(0);await expect(region).toBeFocused();
 await observeNativeTab(page);({menu,region}=await openKeyboard(page,'ContextMenu'));await page.evaluate(()=>window.__biolensContextFocusTrace.mark('before-native-Tab'));await page.keyboard.press('Tab');await expect(menu).toHaveCount(0);const tabOutcome=await page.evaluate(()=>{const trace=window.__biolensContextFocusTrace;trace.mark('after-native-Tab');trace.stop();const node=document.activeElement;return {focused:!!node&&node!==document.body&&node.isConnected&&!node.closest('[hidden],[inert],[role="menu"]'),records:trace.records,nodes:trace.nodes(),overflow:trace.overflow};});terminalFocusLedgers.set(page,{records:tabOutcome.records,nodes:tabOutcome.nodes,overflow:tabOutcome.overflow});expect(tabOutcome.focused).toBe(true);
 // A genuine right-click at a verified visible canvas point. No force/dispatch.
 const point=await page.locator('.scene canvas').evaluate(node=>{const box=node.getBoundingClientRect(),x=Math.max(1,Math.min(innerWidth-2,box.right-12)),y=Math.max(1,Math.min(innerHeight-2,box.top+Math.min(100,box.height/2)));return {x,y,hit:document.elementFromPoint(x,y)===node};});expect(point.hit).toBe(true);await page.mouse.click(point.x,point.y,{button:'right'});menu=menuFor(page);await expect(menu).toBeVisible();await contained(menu,page);await menu.getByRole('menuitem',{name:'Close context menu',exact:true}).click();await expect(menu).toHaveCount(0);await expect(region).toBeFocused();
 ({menu}=await openKeyboard(page));await menu.getByRole('menuitem',{name:'Find gene or location',exact:false}).click();await expect(menu).toHaveCount(0);const search=page.getByRole('combobox',{name:'Search genome',exact:true});await expect(search).toBeFocused();await expect(search).toHaveValue('');
 ({menu}=await openKeyboard(page));await menu.getByRole('menuitem',{name:'Annotate selection',exact:true}).click();await expect(menu).toHaveCount(0);const field=page.getByRole('textbox',{name:'Name highlighted DNA annotation',exact:true});await expect(field).toBeVisible();await expect(field).toBeFocused();await expect(field).toHaveValue('');await testInfo.attach('owned-annotation-preparation',{body:await page.screenshot({path:testInfo.outputPath('owned-annotation-preparation.png')}),contentType:'image/png'});
 // Real GET permission replacement. No front-end auth/state injection.
 f.viewer();await page.reload();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');({menu,region}=await openKeyboard(page));const unavailable=menu.getByRole('menuitem',{name:'Annotate selection',exact:true});await expect(unavailable).toHaveAttribute('aria-disabled','true');const description=await unavailable.getAttribute('aria-describedby');expect(description).toBeTruthy();const reason=menu.locator(`[id=${JSON.stringify(description)}]`);await expect(reason).toBeVisible();await expect(reason).toHaveText('Editing authority is unavailable or this construct is read-only. Return to live editing or create an editable copy.');await unavailable.focus();await page.keyboard.press('Enter');await expect(menu).toBeVisible();await expect(unavailable).toBeFocused();await page.keyboard.press('Escape');await expect(region).toBeFocused();await f.ledger(testInfo);
});

for(const layout of ['studio','immersive'])test(`${layout}: short narrow viewport keeps measured context menu and keyboard tail contained`,async({page},testInfo)=>{
 await page.setViewportSize({width:200,height:200});const f=await fixture(page,layout);await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');const {menu,region}=await openKeyboard(page);await contained(menu,page);await page.keyboard.press('End');const tail=menu.getByRole('menuitem',{name:'Find gene or location',exact:false});await expect(tail).toBeFocused();const visible=await tail.evaluate(node=>{const item=node.getBoundingClientRect(),menu=node.closest('[role="menu"]').getBoundingClientRect();return item.top>=menu.top-1&&item.bottom<=menu.bottom+1&&item.left>=menu.left-1&&item.right<=menu.right+1;});expect(visible).toBe(true);await testInfo.attach('short-context-menu',{body:await page.screenshot({path:testInfo.outputPath('short-context-menu.png')}),contentType:'image/png'});await page.keyboard.press('Escape');await expect(menu).toHaveCount(0);await expect(region).toBeFocused();await f.ledger(testInfo);
});
