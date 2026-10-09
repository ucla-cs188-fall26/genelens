// Copy this test-only source into each isolated snapshot's e2e directory.
// Run from that snapshot: BIOLENS_VISUAL_LABEL identifies the exact source.
// BIOLENS_VISUAL_OUTPUT points to a separate generated-artifact directory.
import {test,expect} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
const {initialState,applyAction}=await import(pathToFileURL(resolve('shared/model.js')).href);
for(const viewport of [{width:1440,height:1000},{width:390,height:844}])test(`matched Studio ${viewport.width}x${viewport.height}`,async({page,browser},testInfo)=>{
  await page.setViewportSize(viewport);
  const user={id:'matched-studio-user',name:'Visual fixture',color:'#66dfb1'};
  const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'sequence',start:0,sequence:'ACGT'.repeat(30),source:'Custom',tracks:[]}});
  state.view={...state.view,span:72,center:60,sceneLevel:'sequence',dockOpen:true,dockHeight:28,camera:null,rotation:0};
  const work={id:'matched-studio-document',owner:user.id,name:'Matched Studio fixture',state,initial:structuredClone(state),events:[],revision:0,members:[user]},errors=[],requests=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(userId=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+userId,JSON.stringify({layout:'studio',arrangements:{studio:{dockOpen:true,dockHeight:28}}}));},user.id);
  await page.route('**/api/**',async route=>{
    const request=route.request(),path=new URL(request.url()).pathname;requests.push({method:request.method(),path});let data=[];
    if(path==='/api/auth/me')data={user};
    else if(path==='/api/workspaces')data=[work];
    else if(path===`/api/workspaces/${work.id}`)data=work;
    else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
    else if(path.endsWith('/events')){const body=request.postDataJSON(),event={...body,revision:++work.revision,userId:user.id};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
    await route.fulfill({json:data});
  });
  await page.goto('/');
  const layouts=page.getByRole('group',{name:'Workspace layout'});
  if(await layouts.count())await layouts.getByRole('button',{name:'Studio',exact:true}).click();
  const canvas=page.locator('.scene canvas');await expect(canvas).toBeVisible();
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  await expect(editor).toBeVisible();await expect(editor).toHaveValue('ACGT'.repeat(30));
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
  await page.waitForTimeout(1000); // Same fixed settling allowance for both source revisions.
  const label=process.env.BIOLENS_VISUAL_LABEL||'unspecified';
  const output=resolve(process.env.BIOLENS_VISUAL_OUTPUT||testInfo.outputDir);
  await mkdir(output,{recursive:true});
  const prefix=`${label}-${viewport.width}x${viewport.height}`;
  await page.screenshot({path:resolve(output,prefix+'.png'),fullPage:true});
  const metadata={label,browser:browser.version(),viewport,dpr:await page.evaluate(()=>devicePixelRatio),fixture:{sequence:'ACGT'.repeat(30),center:60,span:72,dockOpen:true,dockHeight:28,camera:null},assets:await page.evaluate(()=>performance.getEntriesByType('resource').map(entry=>entry.name).filter(name=>/\/assets\//.test(name))),canvas:await canvas.boundingBox(),editor:await editor.boundingBox(),errors,requests,roles:await page.locator('body').ariaSnapshot(),controls:await page.locator('button,summary,[role=toolbar],[role=tab]').evaluateAll(nodes=>nodes.map(node=>({tag:node.tagName,role:node.getAttribute('role'),label:node.getAttribute('aria-label')||node.textContent.trim(),visible:!!(node.offsetWidth||node.offsetHeight||node.getClientRects().length)})))};
  await writeFile(resolve(output,prefix+'.json'),JSON.stringify(metadata,null,2));
  await testInfo.attach('matched-studio-metadata',{body:JSON.stringify(metadata),contentType:'application/json'});
  expect(metadata.dpr).toBe(1);expect(errors).toEqual([]);
});
