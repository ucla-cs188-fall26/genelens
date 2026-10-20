import {test,expect} from '@playwright/test';
import {applyAction} from '../shared/model.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {validateProjectBundle} from '../shared/import-format.js';

// A03: real document/event server, synthetic reference transport only. Camera
// diagnostics read the live projection; no test setter or mocked editing API.
for(const layout of ['Studio','Immersive'])test(`${layout}: pan across an inserted working boundary preserves exact edit ownership`,async({page})=>{
  test.setTimeout(90000);
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
  const created=await page.request.post('/api/workspaces',{data:{name:`A03 indel ${layout}`}});expect(created.ok()).toBeTruthy();let work=await created.json();
  const original='ACGT'.repeat(30),inserted='GGGAAACC';
  async function event(type,payload){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
  // Reference-shaped synthetic data is an inert archived fixture, not trusted
  // live UCSC DNA. Live load validation must not accept fabricated reference.
  const archivedLoad={id:crypto.randomUUID(),revision:++work.revision,userId:user.id,time:Date.now(),type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:original,source:'UCSC',tracks:[]}};
  work.state=applyAction(work.state,archivedLoad);work.events.push(archivedLoad);
  const archive=await createProjectArchive(work);validateProjectBundle(archive);expect(await verifyProjectArchive(archive)).toBe(true);
  const imported=await page.request.post('/api/workspaces/import',{data:archive});expect(imported.ok(),await imported.text()).toBe(true);work=await imported.json();
  await event('edit',{start:60,end:60,sequence:inserted});
  await event('view',{center:1124,span:36,sceneLevel:'sequence',dockOpen:true,camera:null,reducedMotion:true});
  const edited=original.slice(0,60)+inserted+original.slice(60),baselineRevision=work.revision;
  expect(work.state.sequence).toBe(edited);expect(work.state.reference).toBe(original);
  const referenceRequests=[],scientific=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(request.method()==='POST'&&/\/api\/.*(?:optimize|research|train|alphafold|similarity)/.test(request.url()))scientific.push(request.url());});
  await page.route('**/api/organisms',route=>route.fulfill({json:[{id:'hg38',name:'Synthetic human-coordinate fixture'}]}));
  await page.route('**/api/genome/hg38/chromosomes',route=>route.fulfill({json:[{name:'chr1',size:100000}]}));
  await page.route('**/api/region?*',route=>{const url=new URL(route.request().url()),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));referenceRequests.push({start,end});return route.fulfill({json:{genome:'hg38',chrom:'chr1',start,end,sequence:'C'.repeat(end-start),source:'SIMULATED external reference; deliberately differs from working DNA',tracks:[],warnings:[]}});});
  await page.addInitScript(({userId,workspaceId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{userId:user.id,workspaceId:work.id,layout});
  await page.goto('/');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  const getWork=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBeTruthy();return response.json();};
  async function dragCoordinates(center,from,to){
    const bounds=await canvas.boundingBox();
    const points=await canvas.evaluate((node,{center,from,to})=>[from,to].map(coordinate=>{const detail={point:[(coordinate-center)/36*22,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot.projected;}),{center,from,to});
    const screen=point=>({x:bounds.x+(point[0]+1)*bounds.width/2,y:bounds.y+(1-point[1])*bounds.height/2});const a=screen(points[0]),b=screen(points[1]);
    await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:12});await page.mouse.up();
  }
  // Working target lies after the insertion: displayed offsets124..126 refer
  // to original source offsets116..118, NOT reference numbers1124..1126.
  await dragCoordinates(1124,1124.5,1125.5);
  await expect.poll(async()=>{const w=await getWork();return [w.state.selection?.start,w.state.selection?.end];}).toEqual([124,126]);
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(editor).toBeVisible();
  await expect.poll(()=>editor.evaluate(node=>node.value.slice(node.selectionStart,node.selectionEnd))).toBe(edited.slice(124,126));
  expect(edited.slice(124,126)).not.toBe('CC'); // external reference fixture cannot satisfy this target
  // Native replacement uses the selection acquired by the rendered DNA drag.
  await editor.press('T');
  const expected=edited.slice(0,124)+'T'+edited.slice(126);
  await expect.poll(async()=>(await getWork()).state.sequence).toBe(expected);
  const retainedEditor=await editor.elementHandle(),retainedText=await editor.inputValue();
  let after=await getWork();const changes=after.events.filter(item=>item.type==='edit'&&item.revision>baselineRevision);expect(changes).toHaveLength(1);expect(changes[0].payload).toMatchObject({start:124,end:126,sequence:'T'});expect(after.state.reference).toBe(original);
  await page.keyboard.press('Escape');
  // Actual user navigation controls pan the viewport; no direct view event.
  for(let i=0;i<3;i++)await page.getByRole('button',{name:'Pan right',exact:true}).click();
  const preview=page.getByRole('textbox',{name:'Visible reference DNA',exact:true});await expect(preview).toBeVisible();await expect(preview).toHaveAttribute('readonly','');await expect(preview).toHaveValue(/^C+$/);
  // Browsing retains the original editor, visibly read-only, beside the
  // separately labelled reference preview. It must never become reference DNA.
  await expect(editor).toBeVisible();await expect(editor).toHaveAttribute('readonly','');await expect(editor).not.toBeEditable();
  await expect(editor).toHaveValue(retainedText);expect(await editor.evaluate((node,original)=>node===original,retainedEditor)).toBe(true);
  await dragCoordinates(1156.4,1155.5,1157.5);
  await expect(page.getByRole('article',{name:'Anchored feature details'})).toContainText('Selected reference region');
  const referenceText=await preview.inputValue();await preview.focus();await preview.press('A');await expect(preview).toHaveValue(referenceText);
  await expect(page.getByRole('region',{name:'Visible reference preview'})).toContainText('Open this region as a new construct');
  after=await getWork();expect(after.state.sequence).toBe(expected);expect(after.state.reference).toBe(original);expect(after.events.filter(item=>item.type==='edit'&&item.revision>baselineRevision)).toHaveLength(1);expect(after.events.filter(item=>item.type==='load')).toHaveLength(1);
  for(let i=0;i<3;i++)await page.getByRole('button',{name:'Pan left',exact:true}).click();
  await expect(page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true})).toBeVisible();
  await expect(editor).toBeEditable();expect(await editor.evaluate((node,original)=>node===original,retainedEditor)).toBe(true);
  after=await getWork();expect(after.state.sequence).toBe(expected);expect(after.state.reference).toBe(original);expect(referenceRequests.length).toBeGreaterThan(0);expect(scientific).toEqual([]);expect(errors).toEqual([]);
});
