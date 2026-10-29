import {test,expect} from '@playwright/test';
import {tools} from '../shared/examples.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';

const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const dna='ACGT'.repeat(20);
async function setup(page,layout,kind){
  const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
  let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED primer and policy editing'}}));
  work=(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'numeric',start:0,sequence:dna,source:'SIMULATED',tracks:[]}}}).then(json)).workspace;
  await page.addInitScript(({actor,id,layout})=>{
    localStorage.setItem('biolens:hints-dismissed','1');
    localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
    localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
    localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));
  },{actor:user.id,id:work.id,layout});
  const observations={science:0,errors:0};
  page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/optimize/'))observations.science++;});
  page.on('pageerror',()=>observations.errors++);
  await page.goto('/');
  await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);
  await expect(page.locator('.scene canvas').first()).toHaveAttribute('data-interaction-ready','true');
  await invokeWorkspaceCommand(page,tools.find(([id])=>id===kind)[1]);
  return {work,observations,panel:page.locator('section.optimization')};
}

for(const layout of ['studio','immersive']){
  for(const kind of ['primer','multiplex-pcr'])test(`${layout}: ${kind} Escape restores invalid raw while valid values publish immediately`,async({page})=>{
    const {panel,observations}=await setup(page,layout,kind),editor=panel.locator('#solver-input');
    const raw=JSON.stringify({sequence:dna,candidates:[],step:5}).slice(0,-1)+',"unknown":900719925474099312345,"duplicate":1,"duplicate":2}';
    await editor.fill(raw);
    const field=panel.locator('[data-primer-field="step"]');
    await expect(field).toHaveValue('5');
    await field.fill('7');
    const committed=raw.replace('"step":5','"step":7');
    await expect(editor).toHaveValue(committed);
    await field.fill('-');
    await expect(editor).toHaveValue(committed);
    await field.press('Control+Escape');
    await expect(field).toHaveValue('-');
    await field.press('Escape');
    await expect(field).toHaveValue('7');
    await expect(editor).toHaveValue(committed);
    expect(observations).toEqual({science:0,errors:0});
  });

  test(`${layout}: manual policy uses valid visible budget and expiry without executing science`,async({page})=>{
    const {panel,work,observations}=await setup(page,layout,'motif');
    await panel.locator('#solver-input').fill(JSON.stringify({sequence:dna,pattern:'ACGT'}));
    await panel.getByRole('checkbox',{name:/^Authorize local optimization computation for this prepared input/}).check();
    const policy=panel.locator('details.computation-policy');
    await policy.locator(':scope > summary').click();
    await policy.getByRole('textbox',{name:'Policy name',exact:true}).fill('SIMULATED manual visible numeric policy');
    const jobs=policy.getByRole('textbox',{name:'Maximum jobs',exact:true}),hours=policy.getByRole('textbox',{name:'Expires in hours',exact:true});
    const authorize=policy.getByRole('button',{name:'Authorize this bounded input',exact:true});
    await expect(jobs).toHaveValue('1');
    await jobs.fill('');
    await expect(jobs).toHaveValue('');
    await expect(authorize).toBeDisabled();
    await jobs.press('Escape');
    await expect(jobs).toHaveValue('1');
    await jobs.fill('7');
    const automatic=policy.getByRole('checkbox',{name:/^Automatically execute this exact prepared input ONCE/});
    await automatic.check();
    await expect(jobs).toBeDisabled();
    await expect(jobs).toHaveValue('1');
    await automatic.uncheck();
    await expect(jobs).toHaveValue('7');
    await hours.fill('-');
    await hours.press('Enter');
    await expect(hours).toHaveValue('-');
    await expect(authorize).toBeDisabled();
    await hours.press('Escape');
    await expect(hours).toHaveValue('1');
    await jobs.fill('8');
    await hours.fill('2.5');
    await expect(authorize).toBeEnabled();
    await expectWorkspaceSaved(page,layout);
    const before=Date.now(),response=page.waitForResponse(value=>value.request().method()==='POST'&&new URL(value.url()).pathname===`/api/workspaces/${work.id}/computation-policies`);
    await authorize.click();
    const accepted=await response,body=accepted.request().postDataJSON(),created=await json(accepted),after=Date.now();
    expect(body.maxRuns).toBe(8);
    expect(body.maxConcurrent).toBe(1);
    expect(body).not.toHaveProperty('mode');
    expect(body).not.toHaveProperty('confirmAutomatic');
    expect(body.expiresAt).toBeGreaterThanOrEqual(before+2.5*3600000);
    expect(body.expiresAt).toBeLessThanOrEqual(after+2.5*3600000);
    const ledger=await page.request.get(`/api/workspaces/${work.id}/computation-policies`).then(json);
    expect(ledger.policies).toHaveLength(1);
    expect(ledger.policies[0].id).toBe(created.id);
    expect(ledger.runs).toEqual([]);
    expect(observations).toEqual({science:0,errors:0});
  });
}
