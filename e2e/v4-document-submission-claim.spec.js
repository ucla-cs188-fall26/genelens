import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

for(const layout of ['studio','immersive'])test(`${layout}: duplicate Create is blocked, newer input survives and reopened creation is independent of the old bulk`,async({page})=>{
 const guest=await page.request.post('/api/auth/guest',{data:{}});expect(guest.ok()).toBeTruthy();const {user}=await guest.json();
 const response=await page.request.post('/api/workspaces',{data:{name:'Submission original'}});expect(response.ok()).toBeTruthy();const a=await response.json();
 const loaded=await page.request.post(`/api/workspaces/${a.id}/events`,{data:{id:crypto.randomUUID(),revision:a.revision,type:'load',payload:{genome:'custom',chrom:'original',start:0,sequence:'ACGTACGT',source:'SIMULATED'}}});expect(loaded.ok()).toBeTruthy();
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:a.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 async function open(){await invokeWorkspaceCommand(page,'New DNA workspace');return page.getByRole('dialog',{name:'Create a DNA sequence',exact:true});}
 let dialog=await open();await dialog.getByLabel('New DNA sequence',{exact:true}).fill('>captured-one\nACGT\n>captured-two\nTTAA\n');
 let releaseOld,releaseNew,issued=0;const oldGate=new Promise(resolve=>{releaseOld=resolve;}),newGate=new Promise(resolve=>{releaseNew=resolve;});
 await page.route('**/api/workspaces',async route=>{if(route.request().method()==='POST'){const index=++issued;if(index===1)await oldGate;if(index===2)await newGate;}await route.continue();});
 await dialog.getByRole('button',{name:'Create 2 workspaces',exact:true}).dblclick();await expect.poll(()=>issued).toBe(1);await expect(dialog.getByRole('button',{name:'Create 2 workspaces',exact:true})).toBeDisabled();
 await dialog.getByLabel('New DNA sequence',{exact:true}).fill('>newer-input\nCCCC\n');await expect(dialog.getByRole('button',{name:'Create 1 workspace',exact:true})).toBeDisabled();await expect(dialog).toContainText('New input is retained');
 await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();dialog=await open();await dialog.getByLabel('New DNA sequence',{exact:true}).fill('>deliberate-later\nGGGG\n');await dialog.getByRole('button',{name:'Create 1 workspace',exact:true}).click();await expect.poll(()=>issued).toBe(2);
 const oldBulkList=page.waitForResponse(response=>response.request().method()==='GET'&&new URL(response.url()).pathname==='/api/workspaces');releaseOld();await oldBulkList;
 await expect.poll(async()=>{const records=await(await page.request.get('/api/workspaces')).json(),bulk=records.filter(w=>['captured-one','captured-two'].includes(w.name));if(bulk.length!==2)return false;const documents=await Promise.all(bulk.map(async w=>(await page.request.get(`/api/workspaces/${w.id}`)).json()));return documents.every(w=>w.events.at(-1)?.type==='view');}).toBe(true);
 await expect(dialog).toBeVisible();await expect(dialog.getByLabel('New DNA sequence',{exact:true})).toHaveValue('>deliberate-later\nGGGG\n');await expect(dialog.getByRole('button',{name:'Create 1 workspace',exact:true})).toBeDisabled();
 releaseNew();await expect(dialog).toHaveCount(0);await invokeWorkspaceCommand(page,'Open workspace controls');await expect(page.getByRole('combobox',{name:'Select workspace',exact:true}).locator('option:checked')).toHaveText('deliberate-later');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 const records=await(await page.request.get('/api/workspaces')).json(),made=records.filter(w=>['captured-one','captured-two','deliberate-later'].includes(w.name));expect(made).toHaveLength(3);expect(records.filter(w=>w.name==='newer-input')).toHaveLength(0);expect(issued).toBe(3);
 const sequences={};for(const record of made)sequences[record.name]=(await(await page.request.get(`/api/workspaces/${record.id}`)).json()).state.sequence;expect(sequences).toEqual({'captured-one':'ACGT','captured-two':'TTAA','deliberate-later':'GGGG'});expect((await(await page.request.get(`/api/workspaces/${a.id}`)).json()).state.sequence).toBe('ACGTACGT');
});
