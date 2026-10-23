import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {primerCandidates} from '../server/optimization.js';

for(const layout of ['studio','immersive'])for(const tool of ['Primer design','Multiplex PCR panel'])test(`${layout}: ${tool} edits explicit fields without running optimization`,async({page},testInfo)=>{
 const toolKey=tool==='Primer design'?'primer':'multiplex-pcr';
 const user={id:`SIMULATED-fields-${layout}-${toolKey}`,name:'SIMULATED primer owner',guest:false};
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:100,sequence:'ACGT'.repeat(80),source:'SIMULATED',tracks:[]}});
 const work={id:`SIMULATED-primer-${layout}-${toolKey}`,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]},original=structuredClone(work);
 const errors=[],unexpected=[],preparations=[],navigation=[];let overflow=false,currentWork=structuredClone(work);
 const keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(path==='/api/primers'&&request.method()==='POST'){
   const input=request.postDataJSON();keep(preparations,{step:input.step});return route.fulfill({json:primerCandidates(input)});
  }
  if(path==='/api/workspaces/'+work.id+'/events'&&request.method()==='POST'){
   const body=request.postDataJSON();
   // The original explicit design command records this navigation view only.
   if(body.type==='view'&&JSON.stringify(body.payload)==='{"panel":"analysis"}'){
    keep(navigation,{type:body.type,payload:body.payload});
    const event={...body,revision:currentWork.revision+1};
    currentWork={...currentWork,state:applyAction(currentWork.state,event),revision:event.revision,events:[...currentWork.events,event]};
    return route.fulfill({json:{workspace:currentWork,event}});
   }
  }
  if(request.method()!=='GET'){keep(unexpected,{path,method:request.method()});return route.fulfill({status:400,json:{error:'No Run/Apply/provider mutation allowed.'}});}
  let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path==='/api/workspaces/'+work.id)value=work;
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else{keep(unexpected,{path,method:request.method()});return route.fulfill({status:404,json:{error:'Undeclared primer fixture read.'}});}
  return route.fulfill({json:value});
 });
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(tool);
  await palette.getByRole('button',{name:tool,exact:true}).click();
  const fields=page.getByRole('group',{name:'Structured primer preparation',exact:true});await expect(fields).toBeVisible();
  const raw='{"step":5,"sequence":"MANUAL","targets":["manual"],"candidates":[{"id":"manual"}],"advanced":{"raw":9007199254740993,"same":1,"same":2}}';
  const editor=page.locator('#solver-input');await editor.fill(raw);await expect(editor).toHaveValue(raw);
  const before=preparations.length,step=fields.getByRole('textbox',{name:'Candidate search step',exact:true});
  await step.fill('-');await expect(step).toHaveValue('-');await expect(editor).toHaveValue(raw);await expect(fields.getByRole('alert')).toContainText('Finish a valid numeric draft');
  await step.fill('7');await expect(editor).toHaveValue(raw.replace('"step":5','"step":7'));
  await expect(fields).toContainText('Current workspace context (not certification of supplied inputs)');
  if(tool==='Multiplex PCR panel')await expect(fields.getByRole('combobox',{name:'Require every requested target',exact:true})).toBeVisible();
  expect(preparations.length).toBe(before);expect(work).toEqual(original);
  expect(navigation).toEqual([{type:'view',payload:{panel:'analysis'}}]);
  expect(currentWork.state).toEqual({...original.state,view:{...original.state.view,panel:'analysis'}});
  expect(unexpected).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-primer-field-diagnostics',{body:JSON.stringify({errors,unexpected,preparations,navigation,overflow}),contentType:'application/json'});}
});
