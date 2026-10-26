import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

for(const layout of ['studio','immersive'])for(const width of [1440,760,390])test(`${layout}: exact tools and inspector stay separately actionable at ${width}px without losing prepared note`,async({page},testInfo)=>{
 await page.setViewportSize({width,height:1000});
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:`Panel coexistence ${layout} ${width}`}});expect(created.ok()).toBeTruthy();let work=await created.json();const sequence='ACGT'.repeat(50);
 async function command(type,payload){const id=crypto.randomUUID(),revision=work.revision,response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id,revision,type,payload,compact:true}});expect(response.ok(),await response.text()).toBeTruthy();const acknowledged=await response.json();expect(acknowledged.event).toMatchObject({id,type,revision:revision+1});expect(acknowledged.revision).toBe(revision+1);const saved=await page.request.get(`/api/workspaces/${work.id}`);expect(saved.ok(),await saved.text()).toBeTruthy();work=await saved.json();expect(work.revision).toBe(acknowledged.revision);expect(work.events.some(event=>event.id===id&&event.type===type)).toBe(true);}
 await command('load',{genome:'custom',chrom:'local',start:1000,sequence,source:'SIMULATED',tracks:[{id:'local-genes',kind:'genes',source:'SIMULATED',features:[{id:'coexisting-gene',name:'Coexisting gene',start:1020,end:1040}]}]});
 await command('view',{center:1060,span:120,sceneLevel:'sequence',camera:null});
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{[layout]:{dockOpen:false,tracksOpen:true}}}));},{user:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await invokeWorkspaceCommand(page,'Anchored text');
 const note=page.getByRole('textbox',{name:'Genomic annotation text',exact:true});await note.fill('Retained prepared note');
 // The native pointer gene hit is separately retained in transition-intents.
 // Keyboard inspection here exercises the actual same source selection route.
 await invokeWorkspaceCommand(page,'Accessible feature list');
 const records=page.getByRole('dialog',{name:'Genomic evidence records',exact:true}),gene=records.getByRole('button',{name:'Coexisting gene · 1021–1040',exact:true});await gene.focus();await gene.press('Enter');await expect(records).toBeHidden();const inspector=page.locator('.inspector.open'),tools=page.getByRole('region',{name:'Exact genomic tools'});await expect(inspector).toBeVisible();await expect(tools).toBeVisible();await expect(inspector).toContainText('Coexisting gene');
 await note.focus();await page.setViewportSize({width,height:980});await expect(note).toBeFocused();await expect(note).toHaveValue('Retained prepared note');
 await expect.poll(async()=>{const a=await tools.boundingBox(),b=await inspector.boundingBox();if(!a||!b)return false;return a.width>0&&a.height>0&&b.width>0&&b.height>0&&(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);}).toBe(true);
 const open=inspector.getByRole('button',{name:'Frame working feature',exact:true});await open.scrollIntoViewIfNeeded();await expect(open).toBeEnabled();await expect.poll(()=>open.evaluate(node=>{const r=node.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit===node||node.contains(hit);})).toBe(true);await open.click();
 await expect.poll(async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBeTruthy();const next=await response.json();return next.state.view.center;}).toBe(1030);await expect(note).toHaveValue('Retained prepared note');await expect(page.locator('.inspector.open')).toBeVisible();
 const saved=await(await page.request.get(`/api/workspaces/${work.id}`)).json();expect(saved.state.sequence).toBe(sequence);expect(saved.events.filter(event=>event.type==='annotation')).toHaveLength(0);expect(await page.evaluate(()=>document.scrollingElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:testInfo.outputPath('coexisting-exact-tools-inspector.png')});
});
