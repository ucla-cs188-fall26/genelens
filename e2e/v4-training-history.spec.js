import {test,expect} from '@playwright/test';
import {initialState,applyAction,replay} from '../shared/model.js';

// Immutable stored-event fixtures only: no training, inference, Python or
// provider execution is represented by these historical browser assertions.
for(const layout of ['Studio','Immersive'])test(`${layout}: training replay retains exact original datasets and generation requests without consuming live drafts`,async({page})=>{
  const user={guest:false,id:`training-history-${layout}`,name:'Training history fixture'},id='training-history';
  const earlyConfig={model:'recorded-model',epochs:2,seed:13,pairs:[{function:'early function',sequence:'AACC'}]},lateConfig={model:'recorded-model',epochs:4,seed:29,pairs:[{function:'late function',sequence:'GGTT'}]};
  const earlyInput={modelId:'recorded-adapter',function:'recorded early request',temperature:0.2,maxTokens:73},lateInput={modelId:'recorded-adapter',function:'recorded late request',temperature:0.7,maxTokens:91};
  const initial=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'training-history',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});initial.view={...initial.view,center:48,span:72};
  const event=(type,payload,revision)=>({id:`training-history-${revision}`,type,payload,revision,time:revision*100,userId:user.id});
  const model=(config,revision)=>({id:'recorded-adapter',status:'complete',baseModel:'stored-fixture-only',createdAt:revision*100,manifest:{inputs:config}});
  const earlyDesign={modelId:'recorded-adapter',input:earlyInput,sequence:'AACCAA',limitations:'Stored early proposal, not validated.'},lateDesign={modelId:'recorded-adapter',manifest:{inputs:lateInput},sequence:'GGTTGG',limitations:'Stored late proposal, not validated.'};
  const events=[event('view',{panel:'training'},1),event('training',{id:'legacy-adapter',status:'complete',baseModel:'legacy',createdAt:200},2),event('generation',{modelId:'legacy-adapter',sequence:'NNNN',limitations:'Legacy proposal lacks original input.'},3),event('training',model(earlyConfig,4),4),event('generation',earlyDesign,5),event('training',model(lateConfig,6),6),event('generation',lateDesign,7),event('view',{panel:'history'},8)];
  const work={id,owner:user.id,name:'Historical training records',initial,state:replay(initial,events),events,revision:8,members:[user]};
  const liveFields={config:' { "liveOnly": 73 }\n',functionText:'Unsaved current desired function',temperature:1.2};
  const storageKey=field=>'biolens:tool-draft:v1:'+JSON.stringify([id,'training',field]);
  await page.addInitScript(({userId,id,layout,liveFields})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase()}));for(const [field,value]of Object.entries(liveFields))localStorage.setItem('biolens:tool-draft:v1:'+JSON.stringify([id,'training',field]),JSON.stringify({version:1,value}));},{userId:user.id,id,layout,liveFields});
  const writes=[],unexpected=[],errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/**',async route=>{const request=route.request(),path=new URL(request.url()).pathname;let data;
    if(request.method()!=='GET'){writes.push(path);return route.fulfill({status:409,json:{error:'Historical fixture forbids writes'}});}
    if(path==='/api/auth/me')data={user};else if(path==='/api/workspaces')data=[work];else if(path===`/api/workspaces/${id}`)data=work;
    else if(path==='/api/organisms'||path.endsWith('/chromosomes')||/\/(models|similarity|jobs)$/.test(path))data=[];
    else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
    else{unexpected.push(path);return route.fulfill({status:404,json:{error:'Unexpected fixture read'}});}await route.fulfill({json:data});});
  await page.goto('/');const slider=page.getByRole('slider',{name:'History revision',exact:true}),config=page.locator('#training-config'),desired=page.getByRole('textbox',{name:'Desired function',exact:true}),temperature=page.getByRole('spinbutton',{name:'Generation temperature',exact:true});await expect(slider).toBeVisible();
  async function exported(name){const pending=page.waitForEvent('download');await page.getByRole('button',{name,exact:true}).click();const stream=await(await pending).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);return JSON.parse(Buffer.concat(chunks).toString());}
  async function seek(revision){await slider.fill(String(revision));await expect(page.getByRole('region',{name:'Historical playback'})).toContainText(`Revision ${revision}`);await expect(config).toHaveAttribute('readonly','');await expect(desired).toHaveAttribute('readonly','');await expect(temperature).toHaveAttribute('readonly','');await expect(page.getByRole('button',{name:'Start supervised fine-tuning',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Generate DNA',exact:true})).toBeDisabled();await expect(page.getByRole('region',{name:'Pretrained model playground'})).toHaveCount(0);}
  async function recorded(revision,originalConfig,input,proposal){await seek(revision);await expect(config).toHaveValue(JSON.stringify(originalConfig,null,2));await expect(desired).toHaveValue(input.function);await expect(temperature).toHaveValue(String(input.temperature));await expect(page.getByRole('combobox',{name:'Trained model',exact:true})).toHaveValue(input.modelId);expect(await exported('Export dataset')).toEqual(originalConfig);expect(await exported('Export proposal and run inputs')).toEqual({id:`training-history-${revision}`,...proposal});await expect(page.getByRole('button',{name:'Open candidate in genome workspace',exact:true})).toBeDisabled();}
  await recorded(7,lateConfig,lateInput,lateDesign);await recorded(5,earlyConfig,earlyInput,earlyDesign);
  await seek(3);await expect(config).toHaveValue('');await expect(desired).toHaveValue('');await expect(temperature).toHaveValue('');await expect(page.getByText(/training dataset unavailable in this snapshot/)).toBeVisible();await expect(page.getByText(/Generation request unavailable; example defaults are not substituted/)).toBeVisible();await expect(page.getByRole('button',{name:'Export dataset',exact:true})).toBeDisabled();expect(await exported('Export proposal and run inputs')).toEqual({id:'training-history-3',modelId:'legacy-adapter',sequence:'NNNN',limitations:'Legacy proposal lacks original input.'});
  await seek(1);await expect(config).toHaveValue('');await expect(desired).toHaveValue('');await expect(page.getByRole('button',{name:'Export proposal and run inputs',exact:true})).toHaveCount(0);await recorded(7,lateConfig,lateInput,lateDesign);
  await page.getByRole('button',{name:'Return to live',exact:true}).first().click();
  for(const [field,value]of Object.entries(liveFields))expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey(field))).toEqual({version:1,value});
  expect(writes).toEqual([]);expect(unexpected).toEqual([]);expect(errors).toEqual([]);expect(work.state.sequence).toBe('ACGT'.repeat(24));
});
