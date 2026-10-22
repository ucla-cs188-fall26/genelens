import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

// Native App/focus/field retention with synthetic API records, not live science.
for(const layout of ['studio','immersive'])test(`${layout}: owned Escape and explicit tool close retain the actual prompt and return native focus`,async({page})=>{
 const user={id:'owned-close-'+layout,name:'SIMULATED dismissal fixture',guest:false,color:'#66dfb1'},state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-dismissal',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 const original=structuredClone(state),work={id:'owned-close-work-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]},errors=[],writes=[];let overflow=false;
 await page.addInitScript(({id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+id,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{id:user.id,layout});
 page.on('pageerror',error=>{if(errors.length<32)errors.push(error.message.slice(0,2000));else overflow=true;});
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){const body=request.postData()||'';if(writes.length>=32||Buffer.byteLength(body)>8192)overflow=true;else writes.push({path,body});return route.fulfill({status:500,json:{error:'Dismissal must not execute science or write DNA/view events.'}});}
  let data=work;if(path==='/api/auth/me')data={user};else if(path==='/api/organisms')data=[];else if(path==='/api/workspaces')data=[work];else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};else if(path.endsWith('/models')||path.includes('/alphafold/'))data=[];
  await route.fulfill({json:data});
 });
 await page.goto('/');try{await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);}catch(error){error.message+='\nBounded page errors: '+JSON.stringify({errors,overflow});throw error;}
 const search=page.getByRole('combobox',{name:'Search genome',exact:true}),drawer=page.locator('.tool-drawer'),prompt=page.locator('#pretrained-prompt');
 async function open(label){await search.focus();await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(palette).toBeVisible();await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();await expect(palette).toHaveCount(0);}
 await open('Use pretrained model');await expect(prompt).toBeVisible();await expect(prompt).toBeFocused();await prompt.fill('SIMULATED retained local prompt; never submitted.');const handle=await prompt.elementHandle();
 // A native text control owns Escape; the application must not discard its task.
 await prompt.press('Escape');await expect(drawer).toBeVisible();await expect(prompt).toBeFocused();
 await drawer.getByRole('button',{name:'Close tool panel',exact:true}).focus();await page.keyboard.press('Escape');await expect(drawer).toBeHidden();await expect(search).toBeFocused();await expect(prompt).toHaveValue('SIMULATED retained local prompt; never submitted.');
 await open('Use pretrained model');await expect(prompt).toBeVisible();expect(await prompt.evaluate((node,same)=>node===same,handle)).toBe(true);await expect(prompt).toHaveValue('SIMULATED retained local prompt; never submitted.');
 await open('Open workspace controls');const collection=page.locator('[data-ordinary-surface="collection"]');await expect(collection).toBeVisible();if(layout==='immersive')await expect(drawer).toBeHidden();
 await collection.getByRole('button',{name:'Close workspace controls',exact:true}).focus();await page.keyboard.press('Escape');await expect(collection).toBeHidden();await expect(search).toBeFocused();
 await open('Use pretrained model');await expect(prompt).toBeVisible();expect(await prompt.evaluate((node,same)=>node===same,handle)).toBe(true);await expect(prompt).toHaveValue('SIMULATED retained local prompt; never submitted.');
 await drawer.getByRole('button',{name:'Close tool panel',exact:true}).click();await expect(drawer).toBeHidden();await expect(search).toBeFocused();
 expect(overflow).toBe(false);expect(errors).toEqual([]);expect(writes).toEqual([]);expect(work.state).toEqual(original);expect(work.events).toEqual([]);expect(work.revision).toBe(0);
});
