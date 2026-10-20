import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

// Real automatic-analysis worker/scanner; only workspace transport is mocked.
// No result metadata is injected and no provider/scientific submission is made.
for(const layout of ['Studio','Immersive'])test(`${layout}: ORF candidates disclose frame and termination without changing scientific scope`,async({page})=>{
 const user={guest:false,id:'orf-disclosure-user',name:'ORF disclosure tester',color:'#66dfb1'};
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'orf-disclosure-template',start:100,sequence:'ATGAAATAA',source:'SIMULATED',tracks:[]}});
 state.view={...state.view,span:90,center:104.5,sceneLevel:'sequence',dockOpen:true};
 const work={id:'orf-disclosure-document',owner:user.id,name:'ORF disclosure document',state,initial:structuredClone(state),events:[],revision:0,members:[user]},errors=[],scientificRequests=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:false,orfs:false,guides:false,primers:false}));
 });
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;let data=work;
  if(route.request().method()==='POST'&&/train|generate|optimiz|research|predict|submit/.test(path))scientificRequests.push(path);
  if(path==='/api/auth/me')data={user};
  else if(path==='/api/organisms')data=[];
  else if(path==='/api/workspaces')data=[work];
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(path.endsWith('/events')){
   const body=route.request().postDataJSON(),event={...body,revision:++work.revision,userId:user.id,time:Date.now()};
   work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};
  }else if(path.endsWith('/models')||path.includes('/alphafold/')||path.includes('/search'))data=[];
  await route.fulfill({json:data});
 });
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
 const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
 if(!await editor.isVisible())await page.getByRole('button',{name:'Toggle sequence dock'}).click();
 await expect(editor).toHaveValue('ATGAAATAA');
 await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();
 await page.getByRole('button',{name:'Automatic local context',exact:true}).click();
 const context=page.getByRole('region',{name:'Automatic local analysis'});
 await context.getByRole('checkbox',{name:'ORF candidates',exact:true}).check();
 const config=context.getByRole('group',{name:'ORF interpretation'});
 await config.getByRole('combobox',{name:'Genetic code (chosen default)',exact:true}).selectOption('1');
 await config.getByRole('combobox',{name:'Initiation policy',exact:true}).selectOption('ATG');
 await config.getByRole('combobox',{name:'Strands',exact:true}).selectOption('+');
 await config.getByRole('combobox',{name:'Reading frames',exact:true}).selectOption('1,2,3');
 await config.getByRole('combobox',{name:'Partial candidates',exact:true}).selectOption('include');
 const circular=config.getByRole('checkbox',{name:'Interpret supplied template as circular (explicit choice)',exact:true});
 await circular.uncheck();await context.getByLabel('Minimum ORF bases',{exact:true}).fill('3');
 const orfs=context.locator('details').filter({has:page.locator('summary').filter({hasText:/^ORF candidates/})});
 await orfs.locator('summary').click();
 const row=orfs.locator('li').filter({has:page.getByRole('button',{name:/^orf:\+:/})}).first();
 await expect(row.locator('.orf-candidate-disclosure')).toHaveText('Frame 1 (forward strand) · genetic code 1 · observed in-frame stop');
 // Inspection is not navigation or a replacement of the canonical DNA range.
 const before={view:structuredClone(work.state.view),selection:structuredClone(work.state.selection),events:work.events.length};
 await row.getByRole('button').click();
 await expect(page.locator('.inspector')).toContainText('ORF candidate');
 expect(work.state.view).toEqual(before.view);expect(work.state.selection).toEqual(before.selection);
 expect(work.events.slice(before.events).filter(event=>['edit','load','view','selection'].includes(event.type))).toEqual([]);
 await row.getByRole('button').click({modifiers:['Control']});
 await expect.poll(()=>work.state.view.span).toBe(36);
 await expect.poll(()=>work.state.view.center).toBe(104.5);
 expect(work.state.selection).toEqual(before.selection);expect(work.state.sequence).toBe('ATGAAATAA');
 expect([work.state.genome,work.state.chrom,work.state.start]).toEqual(['custom','orf-disclosure-template',100]);
 // Each policy stays explicit while actual edited input refreshes real results.
 for(const sample of [
  {sequence:'AATGAAATAA',frame:2,end:'observed in-frame stop'},
  {sequence:'AAATGAAATAA',frame:3,end:'observed in-frame stop'},
  {sequence:'ATGAAANNNTAA',frame:1,end:'uncertain end at ambiguous triplet'},
  {sequence:'ATGAAA',frame:1,end:'partial end at supplied sequence boundary'},
 ]){
  await editor.fill(sample.sequence);await expect.poll(()=>work.state.sequence).toBe(sample.sequence);
  await expect(row.locator('.orf-candidate-disclosure')).toHaveText(`Frame ${sample.frame} (forward strand) · genetic code 1 · ${sample.end}`);
 }
 await circular.check();
 await expect(row.locator('.orf-candidate-disclosure')).toHaveText('Frame 1 (forward strand) · genetic code 1 · partial end at circular circuit limit');
 await expect(config.getByRole('combobox',{name:'Reading frames',exact:true})).toHaveValue('1,2,3');
 await expect(config.getByRole('combobox',{name:'Partial candidates',exact:true})).toHaveValue('include');
 expect([work.state.genome,work.state.chrom,work.state.start]).toEqual(['custom','orf-disclosure-template',100]);
 expect(work.state.sequence).toBe('ATGAAA');expect(work.state.annotations).toEqual(state.annotations);
 expect(scientificRequests).toEqual([]);expect(errors).toEqual([]);
});
