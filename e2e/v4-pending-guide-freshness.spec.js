import {test,expect} from '@playwright/test';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';

// Real documents/events, but hold the edit response before server dispatch to
// prove freshness during the unpublished interval. No solver is invoked.
for(const layout of ['studio','immersive'])test(`${layout}: pending native edit removes old guide complexes without removing measured genes`,async({page})=>{
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();
  let work=await (await page.request.post('/api/workspaces',{data:{name:'Pending guide freshness'}})).json();
  const sequence='ACGT'.repeat(24),gene={id:'retained-gene',name:'Retained measured gene',start:10,end:75,strand:'+',exons:[{start:10,end:75}],cdsStart:10,cdsEnd:70};
  async function event(type,payload){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
  await event('load',{genome:'custom',chrom:'guide-fixture',start:0,sequence,source:'SIMULATED',tracks:[{id:'genes-fixture',kind:'genes',source:'User import',label:'Measured gene fixture',features:[gene]}]});
  const result={status:'completed',selected:[{id:'pending-guide-fixture',chrom:'guide-fixture',position:30,sequence:sequence.slice(30,50),strand:'+',nuclease:'SpCas9'}]};
  const manifest=finishAnalysisRun(await createAnalysisRun({module:'population-crispr',input:{sequence},state:work.state,workspaceId:work.id}),'completed',{output:result});
  await event('analysis',{kind:'population-crispr',input:{sequence},result,manifest});
  await event('view',{center:40,span:72,sceneLevel:'sequence',geneView:false,dockOpen:true,camera:{position:[0,0,28],target:[0,0,0]}});
  const saved=structuredClone(work),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{user:user.id,id:work.id,layout});
  let release,held=0;const wait=new Promise(resolve=>release=resolve);
  await page.route(`**/api/workspaces/${work.id}/events`,async route=>{if(route.request().method()==='POST'&&route.request().postDataJSON()?.type==='edit'){held++;await wait;}await route.continue();});
  try{
    await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
    await expect(page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout==='studio'?'Studio':'Immersive',exact:true})).toHaveAttribute('aria-pressed','true');
    const guide=page.getByText('SpCas9 · pending-guide-fixture · schematic',{exact:true});
    await expect(guide).toBeVisible();
    const measured=page.getByRole('button',{name:/Retained measured gene.*CDS thick/});await expect(measured).toBeVisible();
    const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await editor.focus();await page.keyboard.press('Control+Home');await page.keyboard.press('Delete');await page.keyboard.type('T');
    await expect.poll(()=>held).toBeGreaterThan(0);await expect(guide).toHaveCount(0);await expect(measured).toBeVisible();
    const current=await (await page.request.get(`/api/workspaces/${work.id}`)).json();
    expect(current.state.sequence).toBe(sequence);expect(current.state.analyses).toEqual(saved.state.analyses);expect(current.state.tracks).toEqual(saved.state.tracks);
    release();await expect.poll(async()=>(await (await page.request.get(`/api/workspaces/${work.id}`)).json()).state.sequence).toBe('T'+sequence.slice(1));
    await expect(guide).toHaveCount(0);await expect(measured).toBeVisible();expect(errors).toEqual([]);
  }finally{release();}
});
