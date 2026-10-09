import {test,expect} from '@playwright/test';
import {initialState,applyAction,replay} from '../shared/model.js';
import {tools,examples} from '../shared/examples.js';
import {researchProjects,researchExamples} from '../shared/research-examples.js';

// Every registered tool gets the same historical contract. These are explicit
// stored-event fixtures, not fresh solver output or scientific correctness proof.
// Input examples contain each tool's structured dataset; fixture labels distinguish
// successive immutable snapshots without claiming a new solver parameter.
const registry=[...tools.map(([id])=>({id,family:'optimization'})),...researchProjects.map(([id])=>({id,family:'research'}))];
for(const layout of ['Studio','Immersive'])for(const {id:kind,family} of registry)test(`${layout}: ${family}/${kind} replay seeks bind original input/output and exclude future ledger`,async({page})=>{
  const user={id:`historical-${family}-${kind}-${layout}`,name:'Historical fixture'};
  const panel=family==='optimization'?'analysis':'research',eventType=family==='optimization'?'analysis':'research';
  const dataset=structuredClone(family==='optimization'?examples[kind]:researchExamples[kind]);
  const earlyInput={...dataset,historicalFixture:'Explicit early saved dataset'},lateInput={...structuredClone(dataset),historicalFixture:'Explicit later saved dataset'};
  if(kind==='motif'){Object.assign(earlyInput,{sequence:'AACCAA',pattern:'AA'});Object.assign(lateInput,{sequence:'CCGGCC',pattern:'CC'});}
  const result=tag=>({status:tag,fixtureLabel:`Stored ${kind} UI output; not executed`,selected:[],matches:[],count:0,...(family==='research'?{metrics:{marker:tag,expected_benefit:tag==='recorded-early'?17:29},monthly:[],groups:[]}:{} )});
  const initial=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'historical',start:0,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[]}});initial.view={...initial.view,center:60,span:72};
  const event=(type,payload,revision)=>({id:`historical-event-${revision}`,type,payload,revision,time:revision*100,userId:user.id});
  const events=[event('view',{panel},1),event(eventType,{kind,input:earlyInput,result:result('recorded-early')},2),event(eventType,{kind,input:lateInput,result:result('recorded-late')},3),event('view',{panel:'history'},4)];
  const work={id:`history-${family}-${kind}`,owner:user.id,name:'Historical source events',initial,state:replay(initial,events),events,revision:4,members:[user]},writes=[],unexpected=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(({userId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase()}));},{userId:user.id,layout});
  await page.route('**/api/**',async route=>{const request=route.request(),path=new URL(request.url()).pathname;let data;
    if(request.method()!=='GET'){writes.push(path);return route.fulfill({status:409,json:{error:'Historical fixture forbids mutations'}});}
    if(path==='/api/auth/me')data={user};else if(path==='/api/workspaces')data=[work];else if(path===`/api/workspaces/${work.id}`)data=work;
    else if(path==='/api/organisms'||path==='/api/research/artifacts'||/\/(models|similarity|jobs)$/.test(path))data=[];
    else if(path.endsWith('/computation-policies'))data={policies:[],runs:[{id:'future-ledger',action:family,status:'completed',createdAt:Date.now()}]};
    else if(path.endsWith('/chromosomes'))data=[];
    else{unexpected.push(path);return route.fulfill({status:404,json:{error:'Unexpected fixture read'}});}
    await route.fulfill({json:data});});
  await page.goto('/');const slider=page.getByRole('slider',{name:'History revision',exact:true});await expect(slider).toBeVisible();
  const input=page.locator(family==='optimization'?'#solver-input':'#research-input'),exportName=family==='optimization'?'Export solution':'Export research result';
  async function seekAndVerify(revision,inputValue,resultValue){
    await slider.fill(String(revision));await expect(page.getByRole('region',{name:'Historical playback'})).toContainText(`Revision ${revision}`);
    await expect(input).toHaveValue(JSON.stringify(inputValue,null,2));await expect(input).toHaveAttribute('readonly','');
    await expect(page.locator('.run-solver')).toBeDisabled();
    await expect(page.getByText('future-ledger',{exact:false})).toHaveCount(0);
    const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:exportName,exact:true}).click();const download=await downloadPromise,stream=await download.createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);const saved=JSON.parse(Buffer.concat(chunks).toString());
    expect(saved.input).toEqual(inputValue);expect(saved.result).toEqual(resultValue);
  }
  await seekAndVerify(3,lateInput,result('recorded-late'));
  await seekAndVerify(2,earlyInput,result('recorded-early'));
  await slider.fill('1');await expect(input).toHaveValue('{}');await expect(page.getByText('No recorded result for this tool at this historical revision.',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:exportName,exact:true})).toHaveCount(0);
  await seekAndVerify(3,lateInput,result('recorded-late'));
  expect(writes).toEqual([]);expect(unexpected).toEqual([]);expect(errors).toEqual([]);expect(work.events).toHaveLength(4);
});
