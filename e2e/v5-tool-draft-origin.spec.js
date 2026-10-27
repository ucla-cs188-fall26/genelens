import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
for(const layout of ['studio','immersive'])test(`${layout}: actual input edit records user intent and reloads exact draft without a run`,async({page})=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED draft origin'}}));
 work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-origin',start:0,sequence:'ACGTACGT',source:'SIMULATED',tracks:[]}}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:work.id,layout});
 const submissions=[],errors=[];
 page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/optimize/'))submissions.push(request.url());});
 page.on('pageerror',error=>errors.push(error.message));
 async function open(){await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await invokeWorkspaceCommand(page,'Motif detection');}
 const drafts=()=>page.evaluate(({actor,id})=>Object.keys(localStorage).filter(key=>key.startsWith('biolens:tool-draft:v2:')).flatMap(key=>{
  try{const identity=JSON.parse(key.slice('biolens:tool-draft:v2:'.length));if(identity[0]!==actor||identity[1]!==id||identity.at(-1)!=='input')return [];return [{key,wrapper:JSON.parse(localStorage.getItem(key))}];}catch{return [];}
 }),{actor:user.id,id:work.id});
 await page.goto('/');await open();
 const editor=page.locator('section.optimization #solver-input');await expect(editor).toBeVisible();
 const defaults=await drafts();expect(defaults.some(row=>row.wrapper._biolensDraftIntent?.origin==='user-edit')).toBe(false);
 const raw=' \n{"sequence":"ACGT","pattern":"AC","unknown":9007199254740993,"duplicate":1,"duplicate":2';
 await editor.fill(raw);await expect(editor).toHaveValue(raw);
 await expect.poll(async()=>(await drafts()).filter(row=>row.wrapper.value===raw&&row.wrapper._biolensDraftIntent?.origin==='user-edit').length).toBe(1);
 const original=(await drafts()).find(row=>row.wrapper.value===raw);expect(original.wrapper.version).toBe(2);
 await page.reload();await open();await expect(page.locator('section.optimization #solver-input')).toHaveValue(raw);
 const restored=(await drafts()).find(row=>row.key===original.key);expect(restored.wrapper.value).toBe(raw);expect(restored.wrapper._biolensDraftIntent).toEqual({version:1,origin:'user-edit'});
 const saved=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(saved.events.filter(event=>['analysis','edit','annotation'].includes(event.type))).toEqual([]);expect(saved.state.sequence).toBe(work.state.sequence);expect(submissions).toEqual([]);expect(errors).toEqual([]);
});
