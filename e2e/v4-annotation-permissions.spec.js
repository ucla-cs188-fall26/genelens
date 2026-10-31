import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
async function preferences(page,user,id,layout){await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id,layout});}
async function manager(page){await invokeWorkspaceCommand(page,'Manage annotations');return page.getByRole('dialog',{name:'Project annotations',exact:true}).getByRole('region',{name:'Project annotations',exact:true});}
async function readonlyAssertions(region,id){
 await expect(region.locator('article')).toHaveCount(1);await region.locator('article').getByRole('button',{name:'Edit details',exact:true}).click();await expect(region.getByLabel(`Rename annotation ${id}`,{exact:true})).toBeVisible();
 const rename=region.getByLabel(`Rename annotation ${id}`,{exact:true}),savedText=await rename.inputValue();
 await expect(rename).toBeEnabled();await expect(rename).toHaveJSProperty('readOnly',true);await rename.focus();await rename.press('End');await rename.press('x');await expect(rename).toHaveValue(savedText);await rename.press('Backspace');await expect(rename).toHaveValue(savedText);
 await expect(region.getByLabel(`Color annotation ${id}`,{exact:true})).toBeDisabled();
 for(const name of ['Edit annotation text','Resolve','Hide','Delete','Reanchor to current selection'])await expect(region.getByRole('button',{name,exact:true})).toBeDisabled();
 await expect(region.getByRole('textbox',{name:'Search annotations',exact:true})).toBeEnabled();
 await region.getByRole('button',{name:'Permission note',exact:true}).click();
}
for(const layout of ['studio','immersive'])for(const mode of ['viewer','replay'])test(`${layout}: ${mode} annotation controls preserve inspection without event requests or recovery writes`,async({page,browser,baseURL})=>{
 const owner=(await json(await page.request.post('/api/auth/guest',{data:{}}))).user;
 let work=await json(await page.request.post('/api/workspaces',{data:{name:`Permission ${layout} ${mode}`}}));
 const read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`));
 async function command(type,payload){work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;}
 // The server resolves this UCSC window against its trusted provider; N only
 // declares its length. All assertions retain the returned canonical DNA.
 await command('load',{genome:'hg38',chrom:'chr1',start:1000,sequence:'N'.repeat(240),source:'UCSC',tracks:[]});
 await command('annotation',{kind:'pin',start:20,end:20,boundary:20,label:'Permission note',color:'#66dfb1'});
 const revision=work.revision,id=work.state.annotations[0].id;await command('view',{center:1060,span:100,sceneLevel:'sequence',dockOpen:false,camera:null});
 let context,client=page,user=owner;
 try{
  if(mode==='viewer'){
   const invitation=await json(await page.request.post(`/api/workspaces/${work.id}/invite`,{data:{role:'viewer'}}));
   context=await browser.newContext({baseURL,viewport:{width:1440,height:1000}});client=await context.newPage();user=(await json(await client.request.post('/api/auth/guest',{data:{}}))).user;await json(await client.request.post('/api/join',{data:{invite:invitation.invite}}));
  }
  await preferences(client,user,work.id,layout);const events=[];client.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname===`/api/workspaces/${work.id}/events`)events.push(request.postDataJSON());});
  await client.route('**/api/**/chromosomes',route=>route.fulfill({json:[{name:'chr1',size:248956422}]}));
  await client.goto('/');await expect(client.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  if(mode==='replay'){
   await invokeWorkspaceCommand(client,'History & replay');
   const slider=client.getByLabel('History revision',{exact:true}).first();await slider.focus();
   for(let current=Number(await slider.inputValue());current>revision;current--)await slider.press('ArrowLeft');
   await expect(client.getByRole('region',{name:'Historical playback',exact:true})).toBeVisible();
  }
  const before=await read(),storageBefore=await client.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([key])=>/recovery|journal/.test(key))));events.length=0;
  const region=await manager(client);await readonlyAssertions(region,id);
  await expect(region).toBeHidden();
  await expect(client.locator('.inspector')).toHaveClass(/open/);
  if(mode==='viewer'){
   await client.getByRole('button',{name:'Sequence editor',exact:true}).click();
   await client.getByRole('button',{name:'Advanced range editor',exact:true}).click();
   const editing=client.locator('.editor-grid');
   await editing.getByRole('textbox',{name:'Annotation label',exact:true}).fill('Local viewer annotation draft');
   for(const name of ['Replace','Insert','Delete','Add annotation'])await expect(editing.getByRole('button',{name,exact:true})).toBeDisabled();
   await expect(editing.getByRole('button',{name:'Remove annotation',exact:true})).toBeDisabled();
   await client.getByRole('button',{name:'Genome browser',exact:true}).click();
   const search=client.getByRole('combobox',{name:'Search genome',exact:true});await search.fill('chr1:2001-2050');await search.press('Enter');
   await client.getByRole('option').first().click();
   await expect(client.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
   await expect(client.getByRole('combobox',{name:'Search genome',exact:true})).toHaveValue('');
   await expect(client.locator('.region-summary strong')).toContainText('chr1:1,990');
   // A private destination may change camera/locus inspection, never the shared
   // working DNA or durable browse/view history of another user's project.
  }
  expect(events).toEqual([]);
  expect(await client.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([key])=>/recovery|journal/.test(key))))).toEqual(storageBefore);
  const after=await read();expect(after.revision).toBe(before.revision);expect(after.state.sequence).toBe(before.state.sequence);expect(after.state.annotations).toEqual(before.state.annotations);
 }finally{await context?.close();}
});
