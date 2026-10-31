import {captureEventAck} from '../server/workspace-ack.js';
import {ownedWorkspaceActionHeader} from '../shared/owned-workspace-action-protocol.js';
import {fulfillPublishedWorkspaceFixture} from './helpers/published-workspace-fixture.js';
import {test,expect} from '@playwright/test';
import {initialState,applyAction,inverseAction} from '../shared/model.js';

// Actual App/commands/task groups and original controls, SIMULATED saved models.
// No model download, training, generation, policy grant or provider request.
for(const layout of ['studio','immersive'])test(`${layout}: Models tasks retain original drafts and model selection without running a computation`,async({page},testInfo)=>{
 const user={id:'SIMULATED-model-task-'+layout,name:'SIMULATED Models owner',guest:false};
 const initial=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED-models',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}}),event={id:'SIMULATED-existing-view',type:'view',payload:{panX:1},revision:1,userId:user.id,time:1700000000000};
 const work={id:'SIMULATED-model-task-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state:applyAction(initial,event),initial:structuredClone(initial),revision:1,events:[event]},original=structuredClone(work);
 let modelsEntryEnabled=false,modelsEntry=null;
 const models=['A','B'].map((suffix,index)=>({id:'SIMULATED-recorded-model-'+suffix,status:'complete',createdAt:1,completedAt:2,baseModel:'SIMULATED recorded base',metrics:{steps:20,pairs:2,validationPairs:0,baseModelRevision:'SIMULATED-base-'+suffix},manifest:{modelVersion:'SIMULATED recorded training method',inputHash:String(index+1).repeat(64),inputs:{pairs:[{function:'SIMULATED one',dna:'ACGT'},{function:'SIMULATED two',dna:'TGCA'}],validationPairs:[]}}}));
 const reads=[],writes=[],unknown=[],errors=[];let overflow=false,historySelection=null;
 const keep=(rows,value)=>{if(rows.length>=96)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:work.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 page.on('request',request=>{if(request.method()!=='POST')return;const body=request.postData()||'';if(Buffer.byteLength(body)>8192)overflow=true;keep(writes,{path:new URL(request.url()).pathname,bytes:Buffer.byteLength(body)});});
 const eventAck=(route,event)=>{const request=route.request(),body=request.postDataJSON(),headers=request.headers();const compact=headers['x-biolens-owned-source']!=='current-action-v1'&&body.compact===true&&ownedWorkspaceActionHeader(headers['x-biolens-owned-action'])?.mode!=='workspace';return fulfillPublishedWorkspaceFixture(route,captureEventAck(work,event,compact,value=>value),'actionAck');};
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(modelsEntryEnabled&&request.method()==='POST'&&path===`/api/workspaces/${work.id}/events`){
   const body=request.postDataJSON();
   expect(modelsEntry).toBe(null);expect(body.revision).toBe(work.revision);expect(body.type).toBe('view');expect(body.payload).toEqual({panel:'training'});expect(typeof body.id).toBe('string');
   modelsEntry={id:body.id,type:body.type,payload:body.payload,revision:work.revision+1,userId:user.id,userName:user.name,color:user.color,time:1700000002000};modelsEntry.inverse=inverseAction(work.state,modelsEntry);work.updatedAt=modelsEntry.time;work.state=applyAction(work.state,modelsEntry);work.events.push(modelsEntry);work.revision=modelsEntry.revision;
   return eventAck(route,modelsEntry);
  }

  if(request.method()!=='GET'){
   let body;try{body=request.postDataJSON();}catch{}
   if(request.method()==='POST'&&path===`/api/workspaces/${work.id}/events`&&writes.length===1&&body?.revision===1&&body.type==='view'&&typeof body.id==='string'&&JSON.stringify(body.payload)===JSON.stringify({panel:'history'})){
    historySelection={id:body.id,type:body.type,payload:body.payload,revision:2,userId:user.id,userName:user.name,color:user.color,time:1700000001000};historySelection.inverse=inverseAction(work.state,historySelection);work.updatedAt=historySelection.time;work.state=applyAction(work.state,historySelection);work.events.push(historySelection);work.revision=2;
    return eventAck(route,historySelection);
   }
   return route.fulfill({status:400,json:{error:'Only the exact explicit History view action is admitted; no computation authorized'}});
  }
  keep(reads,path);let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path.endsWith('/models'))value=models;
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.includes('/alphafold/'))value=[];
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared Models fixture read'}});}
  if(path===`/api/workspaces/${work.id}`)return fulfillPublishedWorkspaceFixture(route,value);
  return route.fulfill({json:value});
 });
 const command=async label=>{await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();};
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await command('Use pretrained model');
  const panel=page.locator('.tool-drawer > .tool-drawer-content section.optimization'),choices=panel.getByRole('group',{name:'Model task',exact:true}),prompt=panel.locator('#pretrained-prompt'),config=panel.locator('#training-config');
  await expect(panel.getByRole('heading',{name:'Models',exact:true})).toBeVisible();await expect(choices.getByRole('button',{name:'Use pretrained',exact:true})).toHaveAttribute('aria-pressed','true');await expect(prompt).toBeFocused();
  for(const label of ['Use pretrained','Train','Generate'])await expect(choices.getByRole('button',{name:label,exact:true})).toBeVisible();
  await expect(panel.locator('[data-model-task="train"]')).toBeHidden();await expect(panel.locator('[data-model-task="generate"]')).toBeHidden();
  await prompt.fill('SIMULATED retained prompt\nNo inference requested.');const promptNode=await prompt.elementHandle();
  await command('Train model');await expect(config).toBeFocused();await expect(choices.getByRole('button',{name:'Train',exact:true})).toHaveAttribute('aria-pressed','true');await expect(prompt).toBeHidden();
  const raw=JSON.stringify({steps:1,maxTokens:64,learningRate:.001,pairs:Array.from({length:27},(_,i)=>({function:'SIMULATED pair '+i,dna:'ACGT'})),validationPairs:[]}).replace(/}$/,',"unknown":9007199254740993,"duplicate":1,"duplicate":2}');
  await config.fill(raw);const configNode=await config.elementHandle();await config.press('Home');await config.press('ArrowRight');const caret=await config.evaluate(node=>({start:node.selectionStart,end:node.selectionEnd}));
  const preview=panel.locator('details[aria-label="Training dataset preview"]');await preview.locator(':scope > summary').click();await preview.getByRole('button',{name:'Next pairs page',exact:true}).click();await expect(preview.locator('[data-training-row="pairs"]')).toHaveCount(2);await expect(preview.locator('[data-training-row="pairs"]').first()).toHaveAttribute('data-original-ordinal','26');
  await command('Generate candidate');const objective=panel.getByRole('textbox',{name:'Desired function',exact:true});await expect(objective).toBeFocused();await expect(choices.getByRole('button',{name:'Generate',exact:true})).toHaveAttribute('aria-pressed','true');await expect(config).toBeHidden();
  const model=panel.getByRole('combobox',{name:'Trained model',exact:true}),temperature=panel.getByRole('textbox',{name:'Generation temperature',exact:true});await model.selectOption('SIMULATED-recorded-model-A');const selectedModel=await model.inputValue();
  await objective.fill('SIMULATED retained objective');const objectiveNode=await objective.elementHandle(),temperatureNode=await temperature.elementHandle();await temperature.fill('0.');await expect(temperature).toHaveValue('0.');await expect(panel.getByRole('button',{name:'Generate DNA',exact:true})).toBeDisabled();
  const selection=await model.inputValue();expect(selection).toBe(selectedModel);
  await command('Use pretrained model');await expect(prompt).toBeFocused();await expect(prompt).toHaveValue('SIMULATED retained prompt\nNo inference requested.');expect(await prompt.evaluate((node,old)=>node===old,promptNode)).toBe(true);
  await command('Train model');await expect(config).toBeFocused();await expect(config).toHaveValue(raw);expect(await config.evaluate((node,old)=>node===old,configNode)).toBe(true);expect(await config.evaluate(node=>({start:node.selectionStart,end:node.selectionEnd}))).toEqual(caret);await expect(preview).toHaveAttribute('open','');await expect(preview.locator('[data-training-row="pairs"]').first()).toHaveAttribute('data-original-ordinal','26');
  const generateChoice=choices.getByRole('button',{name:'Generate',exact:true});await generateChoice.focus();await generateChoice.press('Space');await expect(generateChoice).toHaveAttribute('aria-pressed','true');await expect(objective).toBeVisible();await expect(objective).toHaveValue('SIMULATED retained objective');expect(await objective.evaluate((node,old)=>node===old,objectiveNode)).toBe(true);
  await expect(model).toHaveValue(selectedModel);await expect(temperature).toHaveValue('0.');expect(await temperature.evaluate((node,old)=>node===old,temperatureNode)).toBe(true);await temperature.press('Escape');await expect(temperature).toHaveValue('0');await expect(panel.getByRole('button',{name:'Generate DNA',exact:true})).toBeEnabled();
  await testInfo.attach('models-generate-task-layout',{body:await page.screenshot({path:testInfo.outputPath('models-generate-task-layout.png')}),contentType:'image/png'});
  expect(writes).toEqual([]);await command('History & replay');await expect.poll(()=>work.revision).toBe(2);await page.getByRole('slider',{name:'History revision',exact:true}).fill('0');await expect(page.getByRole('region',{name:'Historical playback',exact:true})).toBeVisible();
  await command('Use pretrained model');await expect(panel.getByRole('heading',{name:'Pretrained model · historical results only',exact:true})).toBeFocused();await expect(panel.locator('#pretrained-prompt')).toHaveCount(0);await expect(panel.getByText(/No current conversation is shown or executed in replay/)).toBeVisible();
  await testInfo.attach('models-historical-task-layout',{body:await page.screenshot({path:testInfo.outputPath('models-historical-task-layout.png')}),contentType:'image/png'});
  await page.getByRole('region',{name:'Historical playback',exact:true}).getByRole('button',{name:'Return to live',exact:true}).click();await command('Use pretrained model');await expect(prompt).toBeFocused();await expect(prompt).toHaveValue('SIMULATED retained prompt\nNo inference requested.');
  await command('Train model');await expect(config).toHaveValue(raw);
  expect(writes).toHaveLength(1);expect(writes[0].path).toBe(`/api/workspaces/${work.id}/events`);expect(historySelection).not.toBe(null);
  expect(unknown).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);expect(work.state).toEqual(applyAction(original.state,historySelection));expect(work.events).toEqual([...original.events,historySelection]);expect(work.state.sequence).toBe(original.state.sequence);expect(work.state.reference).toBe(original.state.reference);

  // LAST: preserve every original no-computation/draft/export gate above, then
  // exercise the actual visible and accessible primary family entry.
  const entryBaseline=structuredClone(work);modelsEntryEnabled=true;
  const modelsEntryButton=page.getByRole('navigation',{name:'Workspace modes',exact:true}).getByRole('button',{name:'Models',exact:true});
  await expect(modelsEntryButton).toBeVisible();await expect(modelsEntryButton).toHaveText('Models');await modelsEntryButton.click();
  await expect.poll(()=>modelsEntry?.revision).toBe(entryBaseline.revision+1);
  await expect(page.locator('.tool-drawer > .tool-drawer-content section.optimization').getByRole('heading',{name:'Models',exact:true})).toBeVisible();
  expect(work.state).toEqual(applyAction(entryBaseline.state,modelsEntry));expect(work.events).toEqual([...entryBaseline.events,modelsEntry]);expect(work.state.sequence).toBe(entryBaseline.state.sequence);
  await testInfo.attach('actual-primary-models-entry',{body:JSON.stringify({event:modelsEntry,revision:work.revision}),contentType:'application/json'});
 }finally{await testInfo.attach('bounded-model-task-diagnostics',{body:JSON.stringify({reads,writes,unknown,errors,overflow}),contentType:'application/json'});}
});
