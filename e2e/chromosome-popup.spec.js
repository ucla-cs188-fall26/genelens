import {test,expect} from '@playwright/test';
import {EventEmitter} from 'node:events';
import {PerspectiveCamera,Vector3,MathUtils} from 'three';
import {initialState,replay} from '../shared/model.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER,sendChromosomeOverviewJSON} from '../server/workspace-json-publication.js';
import {installWorkspaceMutationRoutes} from '../server/workspace-mutation-routes.js';
import {serializedWorkspaceResponse} from '../tests/helpers/serialized-workspace-response.js';

const chromosomes=Array.from({length:24},(_,i)=>({name:`chr${i<22?i+1:i===22?'X':'Y'}`,size:250000000-i*4000000}));
async function fixture(page,level='genome',{hints=false,layout}={}){
  await page.addInitScript(()=>{window.popupPublicationErrors=[];const observe=()=>new MutationObserver(()=>{for(const node of document.querySelectorAll('.toast.error')){const message=node.textContent||'';if(message&&!window.popupPublicationErrors.includes(message)&&window.popupPublicationErrors.length<8)window.popupPublicationErrors.push(message);}}).observe(document.documentElement,{childList:true,subtree:true,characterData:true});if(document.documentElement)observe();else document.addEventListener('DOMContentLoaded',observe,{once:true});});
  await page.addInitScript(({hints,layout})=>{if(hints)localStorage.removeItem('biolens:hints-dismissed');else localStorage.setItem('biolens:hints-dismissed','1');if(layout)localStorage.setItem('biolens:layout:popup-user',JSON.stringify({layout}));},{hints,layout});
  const user={id:'popup-user',name:'Popup tester',color:'#66dfb1',guest:false};
  const initial={...initialState(),genome:'hg38',chrom:'chr1',start:1000,end:1120,sequence:'A'.repeat(120),reference:'A'.repeat(120),source:'UCSC'};
  initial.view={...initial.view,center:125000000,span:level==='genome'?500000000:250000000,sceneLevel:level,camera:null,dockOpen:false};
  const work={id:'popup-fixture',owner:user.id,name:'Popup fixture',initial,state:replay(initial,[]),revision:0,events:[],members:[user]};
  const mutations=[];installWorkspaceMutationRoutes({post:(path,...handlers)=>mutations.push({path,handler:handlers.at(-1)})},{authorize(){},workspace:()=>work,save:async()=>{},data:value=>value,broadcast(){},chromosomes:async()=>chromosomes});
  const mutate=mutations.find(item=>item.path==='/api/workspaces/:id/events').handler;
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    let data=work;
    if(path==='/api/auth/me')data={user};
    else if(path==='/api/organisms')data=[{id:'hg38',name:'Human'}];
    else if(path==='/api/workspaces')data=[work];
    else if(path.endsWith('/chromosomes'))data=chromosomes;
    else if(path.endsWith('/chromosome-overview')){const chrom=url.searchParams.get('chrom'),descriptor=chromosomes.find(item=>item.name===chrom);if(!descriptor)return route.fulfill({status:400,json:{error:'Unknown simulated fixture chromosome'}});const response=serializedWorkspaceResponse({});sendChromosomeOverviewJSON(response,{genome:'hg38',chrom,size:descriptor.size,genes:[],bins:[]});return route.fulfill({headers:Object.fromEntries(response.headers),body:response.wireBody});}
    else if(path.endsWith('/events')&&route.request().method()==='POST'){
      // Original route chooses compact/full acknowledgement from the actual
      // owned-action headers; a bare echoed request is not that protocol.
      const request=route.request(),response=serializedWorkspaceResponse(Object.assign(new EventEmitter(),{statusCode:200,status(value){this.statusCode=value;return this;},json(value){this.wireBody=JSON.stringify(value);return this;}}));
      await mutate({params:{id:work.id},headers:request.headers(),body:request.postDataJSON(),auth:{userId:user.id,user}},response);
      return route.fulfill({status:response.statusCode,headers:Object.fromEntries(response.headers),body:response.wireBody});
    }else if(path.endsWith('/models'))data=[];
    if(route.request().method()==='GET'&&path===`/api/workspaces/${work.id}`){
      // Faithful current workspace constructor metadata for these EXACT bytes;
      // the real client still owns its grant, READ checks and source publication.
      const body=JSON.stringify(data);
      return route.fulfill({body,contentType:'application/json',headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(body))}});
    }
    await route.fulfill({json:data});
  });
  // These controlled HTTP identities do not belong to the live server's auth
  // database. Match their exact room with the original owned-get handshake.
  await page.routeWebSocket(url=>url.pathname==='/socket'&&url.searchParams.get('workspace')===work.id,socket=>{
    expect(new URL(socket.url()).searchParams.get('source')).toBe('owned-get');
    socket.onClose((code,reason)=>{void socket.close({...(code===undefined?{}:{code}),...(reason===undefined?{}:{reason})});});socket.onMessage(()=>{});
    socket.send(JSON.stringify({type:'sync',workspaceId:work.id}));socket.send(JSON.stringify({type:'presence',peers:[]}));
  });
  await page.goto('/');
  const viewport=page.viewportSize(),shortAtlas=level==='genome'&&viewport.width<=760&&viewport.height<=650;
  if(shortAtlas){
    // Short-screen atlas meaning lives in the deliberate Scene controls dialog,
    // checked below after the unchanged native chromosome inspection. Readiness
    // must observe the actual renderer/targets, not a deliberately retracted HUD.
    await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
    await expect(page.locator('button.atlas-chromosome-label')).toHaveCount(24);
    await expect(page.locator('.short-scene-hud').getByRole('button',{name:'Scene controls',exact:true})).toBeVisible();
  }else await expect(page.getByText(level==='genome'?/Reference chromosome atlas ·/:/Ctrl-click chromosome to explore/)).toBeVisible();
  return {work,errors};
}
async function point(page,level,world,dockOpen=false){
  const box=await page.locator('.scene canvas').boundingBox(),aspect=box.width/box.height;
  const distance=Math.max(level==='genome'?32:19,6.5/Math.tan(MathUtils.degToRad(18)),12.5/(Math.tan(MathUtils.degToRad(18))*aspect));
  const camera=new PerspectiveCamera(36,aspect,.1,1000);camera.position.set(0,.5,distance);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  if(dockOpen)camera.setViewOffset(box.width,box.height,0,box.height*.28/2,box.width,box.height);
  const p=new Vector3(...world).project(camera);
  return {x:box.x+(p.x+1)*box.width/2,y:box.y+(1-p.y)*box.height/2};
}
function distanceToBox(p,b){return Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.width),Math.max(b.y-p.y,0,p.y-b.y-b.height));}
async function insideScene(page,locator){
  const scene=await page.locator('.scene').boundingBox(),box=await locator.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(scene.x);expect(box.y).toBeGreaterThanOrEqual(scene.y+32);
  expect(box.x+box.width).toBeLessThanOrEqual(scene.x+scene.width+1);
  expect(box.y+box.height).toBeLessThanOrEqual(scene.y+scene.height-30);
  return box;
}

test('hover follows chromosome bodies across the atlas and does not block the cursor',async({page},testInfo)=>{
  const {errors}=await fixture(page);
  for(const index of [0,10,23]){
    const height=3*chromosomes[index].size/chromosomes[0].size;
    const p=await point(page,'genome',[((index%8)-3.5)*2.8,(1-Math.floor(index/8))*4.5+(3-height)/2,.9]);
    await page.mouse.move(p.x,p.y);
    const tooltip=page.getByRole('tooltip');
    await expect(tooltip.locator('strong')).toHaveText(chromosomes[index].name);
    const box=await insideScene(page,tooltip);
    expect(box.width).toBeLessThanOrEqual(282);
    expect(distanceToBox(p,box)).toBeLessThan(45);
    expect(await tooltip.evaluate(node=>getComputedStyle(node).pointerEvents)).toBe('none');
  }
  await page.screenshot({path:testInfo.outputPath('chromosome-hover.png')});
  expect(errors).toEqual([]);
});

test('atlas click cards tether to the picked chromosome, including label clicks',async({page},testInfo)=>{
  const {work,errors}=await fixture(page),span=work.state.view.span;
  for(const index of [0,10]){
    const height=3*chromosomes[index].size/chromosomes[0].size;
    const p=await point(page,'genome',[((index%8)-3.5)*2.8,(1-Math.floor(index/8))*4.5+(3-height)/2,.9]);
    await page.mouse.click(p.x,p.y);
    const card=page.getByRole('article',{name:'Anchored feature details'});
    await expect(card.locator('header strong')).toHaveText(chromosomes[index].name);
    const box=await insideScene(page,card);
    expect(distanceToBox(p,box)).toBeLessThan(45);
    const scene=await page.locator('.scene canvas').boundingBox();
    const tether=page.locator('[data-scene-html-portal] svg line').last();
    expect(Math.abs(Number(await tether.getAttribute('x1'))-(p.x-scene.x))).toBeLessThan(3);
    expect(Math.abs(Number(await tether.getAttribute('y1'))-(p.y-scene.y))).toBeLessThan(3);
    await card.getByRole('button',{name:'Close feature card'}).click();
    const closeInspector=page.getByRole('button',{name:'Close inspector'});
    if(await closeInspector.isVisible())await closeInspector.click();
  }
  const label=page.getByRole('button',{name:'Select chr18',exact:true}),labelBox=await label.boundingBox();
  await label.click();
  const card=page.getByRole('article',{name:'Anchored feature details'});
  await expect(card.locator('header strong')).toHaveText('chr18');
  const cardBox=await insideScene(page,card);
  expect(distanceToBox({x:labelBox.x+labelBox.width/2,y:labelBox.y+labelBox.height/2},cardBox)).toBeLessThan(100);
  expect(work.state.view.span).toBe(span);expect(work.state.chrom).toBe('chr1');
  await page.screenshot({path:testInfo.outputPath('chromosome-popup.png')});
  expect(errors).toEqual([]);
});

test('chromosome rod cards stay by the picked locus and above the open sequence dock',async({page})=>{
  const {errors}=await fixture(page,'chromosome');
  await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();
  const p=await point(page,'chromosome',[-6,0,.45],true);
  await page.mouse.click(p.x,p.y);
  const card=page.getByRole('article',{name:'Anchored feature details'});
  await expect(card.locator('header strong')).toHaveText('chr1');
  const box=await insideScene(page,card),dock=await page.locator('.studio-bottom-dock').boundingBox();
  expect(box.y+box.height).toBeLessThanOrEqual(dock.y-5);
  expect(distanceToBox(p,box)).toBeLessThan(120);
  expect(errors).toEqual([]);
});

for(const layout of ['studio','immersive'])for(const {width,height} of [{width:1440,height:1000},{width:760,height:900},{width:390,height:520}])test(`${layout}: ${width}x${height} automatic atlas card placement avoids visible first-use help`,async({page},testInfo)=>{
 await page.setViewportSize({width,height});
 const {work,errors}=await fixture(page,'genome',{hints:true,layout}),span=work.state.view.span;
 await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);
 // The restored classic layouts share the original help entry and short-scene HUD.
 const help=page.locator('.first-use-hints'),chrome=help,helpEntry=help.getByRole('button',{name:'Workspace hints',exact:true});
 await expect(help).toBeVisible();
 const scene=await page.locator('.scene').boundingBox(),helpBox=await chrome.boundingBox();expect(helpBox.y).toBeGreaterThanOrEqual(0);expect(helpBox.y+helpBox.height).toBeLessThanOrEqual(height);expect(helpBox.y+helpBox.height).toBeLessThanOrEqual(scene.y+1);expect(helpBox.x).toBeGreaterThanOrEqual(0);expect(helpBox.x+helpBox.width).toBeLessThanOrEqual(width);expect(scene.height).toBeGreaterThan(0);
 const labels=page.locator('button.atlas-chromosome-label');await expect(labels).toHaveCount(24);await expect.poll(()=>labels.evaluateAll(elements=>elements.every(element=>{const r=element.getBoundingClientRect();return r.width>0&&r.height>0&&element.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}))).toBe(true);
 await expect(page.getByRole('dialog',{name:'Navigation and editing hints',exact:true})).toHaveCount(0);
 // A keyboard-focused viewer keeps its reset cue, including focus moving into
 // the cue. A physical atlas click must not reveal that cue over its target.
 const focusObservation=()=>page.locator('.scene').evaluate(node=>{const active=document.activeElement,hint=node.querySelector('#viewer-keyboard-hint');return {sceneFocused:active===node,sceneFocusVisible:node.matches(':focus-visible'),activeTag:active?.tagName,activeClass:typeof active?.className==='string'?active.className:null,focusedDescendant:!!active&&active!==node&&node.contains(active),hintDisplay:hint?getComputedStyle(hint).display:null,hintDirectChild:hint?.parentElement===node};});
 await page.keyboard.press('Tab');await page.locator('.scene').focus();const programmatic=await focusObservation();
 // Use an actual keyboard route for keyboard-only CSS, not Playwright's
 // programmatic focus heuristic. Keep its preceding observation as evidence.
 await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();let tabSteps=0;
 while(tabSteps<80&&!await page.locator('.scene').evaluate(node=>document.activeElement===node)){await page.keyboard.press('Tab');tabSteps++;}
 const keyboard=await focusObservation();await testInfo.attach('bounded-viewer-focus-observation',{body:JSON.stringify({layout,width,height,programmatic,keyboard,tabSteps}),contentType:'application/json'});
 await expect(page.locator('.scene')).toBeFocused();expect(keyboard.sceneFocusVisible).toBe(true);const keyboardHint=page.locator('#viewer-keyboard-hint');await expect(keyboardHint).toBeVisible();const keyboardReset=keyboardHint.getByRole('button',{name:'Reset navigation view',exact:true});await page.keyboard.press('Tab');await expect(keyboardReset).toBeFocused();await expect(keyboardHint).toBeVisible();await keyboardReset.press('Enter');
 await page.getByRole('button',{name:'Select chr17',exact:true}).click();
 const card=page.getByRole('article',{name:'Anchored feature details',exact:true});
 await expect(card.locator('header strong')).toHaveText('chr17');
 await expect(keyboardHint).toBeHidden();
 // Keyboard traversal can normally scroll the horizontal modebar. Reveal its
 // existing entry before measuring a pointer hit, as for the dialog's Got it.
 await helpEntry.scrollIntoViewIfNeeded();
 await expect.poll(async()=>{const a=await card.boundingBox(),b=await chrome.boundingBox();return !!a&&!!b&&(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);}).toBe(true);
 for(const button of [card.getByRole('button',{name:'Close feature card',exact:true}),helpEntry]){
  const bounds=await button.boundingBox();expect(bounds.x).toBeGreaterThanOrEqual(0);expect(bounds.y).toBeGreaterThanOrEqual(0);expect(bounds.x+bounds.width).toBeLessThanOrEqual(width);expect(bounds.y+bounds.height).toBeLessThanOrEqual(height);
  expect(await button.evaluate(node=>{const r=node.getBoundingClientRect();return node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
 }
 await helpEntry.click();const hints=page.getByRole('dialog',{name:'Navigation and editing hints',exact:true}),guidance=hints.locator('.first-use-hints-text');await expect(hints).toBeVisible();await expect(guidance).toContainText('With a mouse, drag empty space to rotate; hold the right or middle button to pan.');await expect(guidance).toContainText('After closing this dialog, with workspace focus: F frames the selection and Home frames opened DNA.');await expect(guidance).toHaveAttribute('tabindex','0');if(height===520){await page.setViewportSize({width,height:360});await expect.poll(()=>guidance.evaluate(element=>element.scrollHeight>element.clientHeight)).toBe(true);await guidance.focus();await guidance.press('End');await expect.poll(()=>guidance.evaluate(element=>element.scrollTop+element.clientHeight>=element.scrollHeight-1)).toBe(true);await guidance.press('Home');await expect.poll(()=>guidance.evaluate(element=>element.scrollTop)).toBe(0);}const gotIt=hints.getByRole('button',{name:'Got it',exact:true});await gotIt.scrollIntoViewIfNeeded();expect(await gotIt.evaluate(node=>{const r=node.getBoundingClientRect();return node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);await gotIt.click();await expect(hints).toHaveCount(0);await expect(help).toHaveCount(0);if(height===520)await page.setViewportSize({width,height});
 await expect(card.locator('header strong')).toHaveText('chr17');await card.getByRole('button',{name:'Close feature card',exact:true}).click();
 expect(work.state.view.span).toBe(span);expect(work.state.chrom).toBe('chr1');expect(errors).toEqual([]);
 if(height===520){
  const canvas=await page.locator('.scene canvas').elementHandle(),sceneHandle=await page.locator('.scene').elementHandle(),hud=page.locator('.short-scene-hud');
  await expect(hud).toBeVisible();
  const sceneBounds=await page.locator('.scene').boundingBox(),canvasBounds=await page.locator('.scene canvas').boundingBox();
  const hudBounds=await hud.boundingBox();expect(hudBounds.height).toBe(44);if(layout==='studio')expect(Math.abs(sceneBounds.y-hudBounds.y-hudBounds.height)).toBeLessThan(1);else expect(sceneBounds.y).toBeGreaterThanOrEqual(hudBounds.y-1);expect(sceneBounds.y).toBeGreaterThanOrEqual(0);expect(sceneBounds.y+sceneBounds.height).toBeLessThanOrEqual(height);
  await expect(page.getByRole('button',{name:'Select chr1',exact:true})).toHaveAttribute('aria-description',/0 gene regions/);await expect(page.getByRole('button',{name:/^Retry genes for/})).toHaveCount(0);
  // Immersive intentionally keeps its Canvas behind the compact HUD. Verify
  // actual native targets instead of imposing Studio's different inset policy.
  const atlasHits=await page.locator('button.atlas-chromosome-label').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect(),top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {name:node.getAttribute('aria-label'),rect:{x:r.x,y:r.y,width:r.width,height:r.height},hit:top===node||node.contains(top)};}));await testInfo.attach('short-classic-native-targets',{body:JSON.stringify({layout,sceneBounds,canvasBounds,hudBounds,atlasHits}),contentType:'application/json'});expect(atlasHits).toHaveLength(24);expect(atlasHits.every(item=>item.hit)).toBe(true);await testInfo.attach('short-classic-native-targets-view',{body:await page.screenshot({path:testInfo.outputPath('short-classic-native-targets.png')}),contentType:'image/png'});
  expect(Math.abs(canvasBounds.y-sceneBounds.y)).toBeLessThan(1);
  expect(Math.abs(canvasBounds.height-sceneBounds.height)).toBeLessThan(1);
  await hud.getByRole('button',{name:'Scene controls',exact:true}).click();
  const controls=page.getByRole('dialog',{name:'Scene controls',exact:true});
  await expect(controls.getByRole('button',{name:'Genome',exact:true})).toBeVisible();
  await expect(controls).toContainText('Reference chromosome atlas · lengths scaled to bp · not physical folding');
  await expect(controls).toContainText('Side markers: observed gene coverage summaries · exact bands: gene spans');
  await expect(controls).toContainText('24 of 24 reference sequences shown');
  await expect(controls).toContainText('hg38');
  await expect(controls.getByRole('button',{name:'Reset to head-on view',exact:true})).toBeVisible();
  await controls.getByRole('button',{name:'Bases',exact:true}).click();
  await controls.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();
  await expect(controls).toHaveCount(0);
  const label=page.getByRole('textbox',{name:'Name highlighted DNA annotation',exact:true});
  await expect(label).toBeVisible();await label.fill('Resize-retained preparation');
  const labelHandle=await label.elementHandle();
  await page.setViewportSize({width,height:844});await expect(hud).toBeHidden();await expect(label).toHaveValue('Resize-retained preparation');
  await page.setViewportSize({width,height});await expect(hud).toBeVisible();await expect(label).toHaveValue('Resize-retained preparation');
  expect(await labelHandle.evaluate(node=>node.isConnected&&node===document.querySelector('input[aria-label="Name highlighted DNA annotation"]'))).toBe(true);
  expect(await canvas.evaluate(node=>node.isConnected&&node===document.querySelector('.scene canvas'))).toBe(true);
  expect(await sceneHandle.evaluate(node=>node.isConnected&&node===document.querySelector('.scene'))).toBe(true);
  expect(errors).toEqual([]);
 }
 const publicationErrors=await page.evaluate(()=>window.popupPublicationErrors);await testInfo.attach('classic-fixture-publication-errors',{body:JSON.stringify({layout,width,height,publicationErrors}),contentType:'application/json'});expect(publicationErrors).toEqual([]);
});

for(const layout of ['studio','immersive'])for(const width of [1440,760,390])test(`${layout}: ${width}px atlas labels have distinct native hit areas and touch-readable full inspection`,async({page},testInfo)=>{
 await page.setViewportSize({width,height:900});const {work,errors}=await fixture(page),before={chrom:work.state.chrom,span:work.state.view.span};await page.getByRole('button',{name:layout==='studio'?'Studio':'Immersive',exact:true}).click();const labels=page.locator('button.atlas-chromosome-label');await expect(labels).toHaveCount(24);
 await expect.poll(()=>labels.evaluateAll(elements=>elements.every(element=>element.getAttribute('aria-description')?.endsWith('base pairs · 0 gene regions')))).toBe(true);
 await expect(page.getByRole('button',{name:'Select chr18',exact:true})).toHaveAttribute('aria-description','182,000,000 base pairs · 0 gene regions');
 const boxes=await labels.evaluateAll(elements=>elements.map(element=>{const b=element.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height,name:element.getAttribute('aria-label'),description:element.getAttribute('aria-description'),direction:getComputedStyle(element).flexDirection};}));
 for(const box of boxes){expect(box.direction).toBe('column');expect(box.description).toMatch(/base pairs · (Loading genes|Genes unavailable|(?:Partial · )?\d+ gene regions)/);expect(box.width).toBeGreaterThan(0);expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width);}
 for(let i=0;i<boxes.length;i++)for(let k=i+1;k<boxes.length;k++){const a=boxes[i],b=boxes[k];expect(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y,`${a.name} intersects ${b.name}`).toBeTruthy();}
 const label=page.getByRole('button',{name:'Select chr18',exact:true});await expect(label).toBeVisible();expect(await label.evaluate(element=>{const b=element.getBoundingClientRect();return element.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));})).toBe(true);const description=await label.getAttribute('aria-description');await label.click();const card=page.getByRole('article',{name:'Anchored feature details'});await expect(card.locator('header strong')).toHaveText('chr18');await expect(card).toContainText(description);expect(work.state.chrom).toBe(before.chrom);expect(work.state.view.span).toBe(before.span);if(width<=600){await expect(label.locator('.atlas-chromosome-size')).toBeHidden();await expect(label.locator('.atlas-chromosome-status')).toBeHidden();}else{await expect(label.locator('.atlas-chromosome-size')).toBeVisible();await expect(label.locator('.atlas-chromosome-status')).toBeVisible();}expect(errors).toEqual([]);await page.screenshot({path:testInfo.outputPath(`atlas-labels-${layout}-${width}.png`)});
});



