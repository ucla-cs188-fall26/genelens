import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {tools,examples} from '../shared/examples.js';
import {researchProjects,researchExamples} from '../shared/research-examples.js';
import {classifierParityFixture} from './helpers/ancestry-classifier-parity.js';

// This suite validates UI routing, ownership, immutable exports and layout parity.
// Scientific execution is deliberately mocked; solver correctness and typed genomic
// mapping remain covered by the existing solver/adapter/scene suites.
const sequence='ATGGCTTAA';
const registry=[...tools.map(([id,label])=>({id,label,family:'optimization'})),...researchProjects.map(([id,label])=>({id,label,family:'research'}))];
async function dataset(tool){
  if(tool.id==='ancestry-classifier')return structuredClone((await classifierParityFixture()).input);
  const input=structuredClone(tool.family==='research'?researchExamples[tool.id]:examples[tool.id]);
  if(tool.id==='codon')Object.assign(input,{sequence,protein:'MA*',geneticCode:1});
  if(tool.id==='motif')Object.assign(input,{sequence,pattern:'ATG'});
  return input;
}
function output(tool){
  const base={status:'completed',feasible:true,fixtureLabel:`UI parity fixture: ${tool.id}`,assumptions:'Mocked UI output, not a scientific execution or biological validation.'};
  const specialized={
    codon:{sequence:'ATGGCCTAA'},assembly:{sequence:'ACGTTGCAGGATTCCGA'},
    motif:{pattern:'ATG',hits:[{start:0,end:3,strand:'+',sequence:'ATG'}]},
    ancestry:{scores:[{population:'Explicit fixture population',relativeLikelihood:1}]},
    'ancestry-classifier':{classification:'EUR',classifierConfidence:.8,interpretation:'Explicit mocked UI category/confidence; not a real ancestry estimate or percentages.'},
    haplotype:{haplotypes:['001100','110011']},breeding:{route:[{parents:['Parent-A','Parent-B'],offspring:'fixture'}]},
    metabolic:{fluxes:{fixtureReaction:0}},regulatory:{interventions:[],trajectory:[{fixture:0}]},
    rare:{metrics:{expected_benefit:0},allocations:[]},tissue:{metrics:{expected_detection:0},per_gene:{GENE1:0}},nanopore:{metrics:{information_gain:0},reads:[],breakpoint_coverage:[]},
  };
  return {...base,...(specialized[tool.id]||{selected:[]}),...(tool.family==='research'?{method:'Mocked UI adapter',data_source:'explicit simulated fixture'}:{solver:'Mocked UI adapter'})};
}
async function keyboard(locator){await locator.focus();await expect(locator).toBeFocused();await locator.press('Enter');}
async function fixture(page,tool,{holdPrimers=false}={}){
  const classifier=tool.id==='ancestry-classifier'?await classifierParityFixture():null;
  let releasePrimers;
  const primersReleased=new Promise(resolve=>{releasePrimers=resolve;});
  const user={guest:false,id:'parity-user',name:'Parity tester'};
  const state=applyAction(initialState(),{id:'parity-source',type:'load',payload:{genome:'custom',chrom:'construct',start:0,sequence,source:'Explicit UI parity construct',tracks:[]}});
  state.view={...state.view,span:36,center:4.5,sceneLevel:'sequence',dockOpen:true};
  const work={id:'tool-parity-workspace',owner:user.id,name:'Tool parity workspace',state,initial:structuredClone(state),events:[],revision:0,members:[user]},requests=[],errors=[],unexpected=[];
  const expectedOutput=output(tool);
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname,post=route.request().method()==='POST',body=post?route.request().postDataJSON():null;
    if(post)requests.push({path,body});let data;
    if(holdPrimers&&path==='/api/primers')await primersReleased;
    if(path==='/api/auth/me')data={user};
    else if(path==='/api/ancestry/classifier'&&classifier)data=classifier.metadata;
    else if(path==='/api/organisms'||(!post&&path==='/api/genome/hg38/chromosomes'))data=[];
    else if(path==='/api/workspaces')data=[work];
    else if(path===`/api/workspaces/${work.id}`)data=work;
    else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
    else if(path.endsWith('/models')||path.endsWith('/alphafold/jobs')||path.endsWith('/alphafold/similarity')||path.endsWith('/structure-evidence')||path==='/api/research/artifacts'||path==='/api/guides'||path==='/api/primers')data=[];
    else if(path===`/api/optimize/${tool.id}`||path===`/api/workspaces/${work.id}/research/${tool.id}`)data=expectedOutput;
    else if(path===`/api/workspaces/${work.id}/events`){const event={...body,revision:++work.revision,userId:user.id,time:Date.now()};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
    else{unexpected.push(path);await route.fulfill({status:404,json:{error:'Undeclared parity fixture endpoint: '+path}});return;}
    await route.fulfill({json:data});
  });
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  return {work,requests,errors,unexpected,expectedOutput,releasePrimers};
}

for(const mode of ['Studio','Immersive'])for(const tool of registry)test(`${mode}: ${tool.family}/${tool.id} explicit input, keyboard run, immutable result/export`,async({page})=>{
  const {work,requests,errors,unexpected,expectedOutput}=await fixture(page,tool),input=await dataset(tool);
  const layouts=page.getByRole('group',{name:'Workspace layout'});
  await keyboard(layouts.getByRole('button',{name:mode,exact:true}));
  await keyboard(page.getByRole('button',{name:tool.family==='optimization'?'Optimization studio':'Research prototypes',exact:true}));
  const editor=page.locator(tool.family==='optimization'?'#solver-input':'#research-input');
  const panel=page.locator('section.optimization').filter({has:editor});
  await keyboard(panel.locator('.tool-strip').getByRole('button',{name:tool.label,exact:true}));
  await expect(editor).toBeVisible();
  await panel.locator('.inline-actions input[type=file]').setInputFiles({name:`explicit-${tool.id}.json`,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(input))});
  await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(input);
  if(tool.family==='optimization')await expect(panel.getByText(/^Field ownership:/)).toContainText('user-supplied');
  const scientific=()=>requests.filter(request=>/\/optimize\/|\/research\/(rare|tissue|nanopore)$|\/alphafold\/(jobs|similarity)$|\/train$|\/generate$/.test(request.path));
  expect(scientific()).toEqual([]);
  await keyboard(layouts.getByRole('button',{name:mode==='Studio'?'Immersive':'Studio',exact:true}));
  await keyboard(layouts.getByRole('button',{name:mode,exact:true}));
  await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(input);expect(scientific()).toEqual([]);
  await keyboard(panel.getByRole('button',{name:tool.family==='optimization'?'Run optimization':'Run research model',exact:true}));
  await expect(panel.locator('.solver-status')).toContainText('completed');
  await expect.poll(()=>scientific().length).toBe(1);
  const submitted=scientific()[0];
  if(tool.family==='optimization'){
    const {computation,...sent}=submitted.body;expect(sent).toEqual(input);expect(computation.workspaceId).toBe(work.id);expect(computation.requestId).toBeTruthy();expect(computation.trigger).not.toBe('policy');
  }else{expect(submitted.body.input).toEqual(input);expect(submitted.path).toBe(`/api/workspaces/${work.id}/research/${tool.id}`);expect(submitted.body.runId).toBeTruthy();expect(submitted.body.computation?.trigger).not.toBe('policy');}
  await expect.poll(()=>work.events.filter(event=>event.type===(tool.family==='optimization'?'analysis':'research')).length).toBe(1);
  const saved=work.events.find(event=>event.type===(tool.family==='optimization'?'analysis':'research'));
  expect(saved.payload.manifest.workspaceId).toBe(work.id);expect(saved.payload.manifest.module).toBe(tool.id);expect(saved.payload.manifest.inputs).toEqual(input);
  await keyboard(panel.locator('summary').filter({hasText:tool.family==='optimization'?'Full result and solver model':'Full run output'}));
  await expect(panel.locator('details[open]').filter({hasText:'UI parity fixture:'})).toContainText(expectedOutput.fixtureLabel);
  // Editing the next draft must not rewrite the completed run's export.
  await editor.fill(JSON.stringify({...input,parityUnsubmittedDraft:true}));
  const downloading=page.waitForEvent('download');
  await keyboard(panel.getByRole('button',{name:tool.family==='optimization'?'Export solution':'Export research result',exact:true}));
  const download=await downloading,bundle=JSON.parse(await fs.readFile(await download.path(),'utf8'));
  expect(bundle.input).toEqual(input);expect(bundle.result).toEqual(expectedOutput);expect(bundle.manifest.workspaceId).toBe(work.id);expect(bundle.manifest.id).toBe(saved.payload.manifest.id);
  expect(scientific()).toHaveLength(1);expect(work.state.sequence).toBe(sequence);expect(work.events.filter(event=>event.type==='edit')).toEqual([]);expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});

for(const mode of ['Studio','Immersive'])for(const malformedDraft of [false,true])test(`${mode}: delayed primer preparation cannot augment a newer explicit imported dataset${malformedDraft?' after malformed JSON draft':''}`,async({page})=>{
  const tool=registry.find(item=>item.id==='multiplex-pcr'),input=await dataset(tool);
  expect(input).not.toHaveProperty('sequence');
  const {work,requests,errors,unexpected,releasePrimers}=await fixture(page,tool,{holdPrimers:true});
  await keyboard(page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:mode,exact:true}));
  await keyboard(page.getByRole('button',{name:'Optimization studio',exact:true}));
  const editor=page.locator('#solver-input'),panel=page.locator('section.optimization').filter({has:editor});
  await keyboard(panel.locator('.tool-strip').getByRole('button',{name:tool.label,exact:true}));
  await expect.poll(()=>requests.filter(request=>request.path==='/api/primers').length).toBeGreaterThan(0);
  if(malformedDraft){await editor.fill('{"unfinished":');await expect(editor).toHaveValue('{"unfinished":');}
  const imported=JSON.stringify(input);
  await panel.locator('.inline-actions input[type=file]').setInputFiles({name:'explicit-primer-dataset.json',mimeType:'application/json',buffer:Buffer.from(imported)});
  // File.text() is asynchronous; do not parse the intentionally malformed old
  // draft before the exact imported text has reached the native editor.
  await expect(editor).toHaveValue(imported);
  await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(input);
  const importedDraft=await editor.inputValue();
  const completed=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/primers');
  releasePrimers();await (await completed).finished();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await expect(editor).toHaveValue(importedDraft);
  await expect(panel.getByRole('status').filter({hasText:'Imported dataset is pinned, including omitted fields.'})).toBeVisible();
  expect(JSON.parse(await editor.inputValue())).not.toHaveProperty('sequence');
  expect(requests.filter(request=>request.path.startsWith('/api/optimize/'))).toEqual([]);
  await keyboard(panel.getByRole('button',{name:'Run optimization',exact:true}));
  await expect(panel.locator('.solver-status')).toContainText('completed');
  const submitted=requests.filter(request=>request.path.startsWith('/api/optimize/'));
  expect(submitted).toHaveLength(1);expect(submitted[0].path).toBe('/api/optimize/multiplex-pcr');
  const {computation,...sent}=submitted[0].body;expect(sent).toEqual(input);expect(sent).not.toHaveProperty('sequence');expect(computation.workspaceId).toBe(work.id);
  expect(work.state.sequence).toBe(sequence);expect(work.events.filter(event=>event.type==='edit')).toEqual([]);
  expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});
