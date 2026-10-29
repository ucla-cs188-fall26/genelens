import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const cases=[
  {name:'guide efficiency',open:'details.guide-dataset-fields',command:'CRISPR guide selection',model:{targets:['t'],candidates:[{id:'g',targets:['t'],efficiency:0.8,offTarget:0}]},field:'[data-guide-row-field="candidates:efficiency"]',original:'0.8',next:'0.7',token:'"efficiency":0.8',replacement:'"efficiency":0.7'},
  {name:'codon preference',command:'Codon optimization',model:{sequence:'GCT',protein:'A',frequencies:{GCT:0.2}},select:[['Standard-code codon','GCT']],fieldLabel:'Preference draft for selected codon',original:'0.2',next:'0.3',token:'"GCT":0.2',replacement:'"GCT":0.3'},
  {name:'metabolic coefficient',command:'Metabolic engineering',model:{metabolites:['M'],reactions:[{id:'r',stoichiometry:{M:-1},lower:0,upper:10}],product:'r'},select:[['Original reaction identity','r'],['Original metabolite identity','M']],fieldLabel:'Stoichiometric coefficient draft',original:'-1',next:'-2',token:'"M":-1',replacement:'"M":-2'},
  {name:'sequencing probability',command:'Sequencing strategy',model:{individuals:[{id:'p',variants:{v:0.2}}],weights:{v:1}},select:[['Original sequencing individual identity','p'],['Original sequencing variant identity','v']],fieldLabel:'Variant presence probability draft',original:'0.2',next:'0.3',token:'"v":0.2',replacement:'"v":0.3'},
  {name:'guide target coverage',open:'details.guide-dataset-fields',command:'CRISPR guide selection',model:{targets:[{id:'t',coverage:1}],candidates:[{id:'g',targets:['t'],efficiency:0.8,offTarget:0},{id:'h',targets:['t'],efficiency:0.7,offTarget:0}]},field:'[data-guide-row-field="targets:coverage"]',original:'1',next:'2',token:'"coverage":1',replacement:'"coverage":2'},
  {name:'guide off-target score',open:'details.guide-dataset-fields',command:'CRISPR guide selection',model:{targets:['t'],candidates:[{id:'g',targets:['t'],efficiency:0.8,offTarget:0.1}]},field:'[data-guide-row-field="candidates:offTarget"]',original:'0.1',next:'0.2',token:'"offTarget":0.1',replacement:'"offTarget":0.2'},
  {name:'metabolic constraint RHS',command:'Metabolic engineering',model:{metabolites:['M'],reactions:[{id:'r',stoichiometry:{M:-1},lower:0,upper:10}],product:'r',constraints:[{coefficients:{r:1},op:'<=',rhs:4}]},select:[['Original constraint occurrence','0']],fieldLabel:'Constraint right-hand side draft',original:'4',next:'5',token:'"rhs":4',replacement:'"rhs":5'},
  {name:'metabolic constraint coefficient',command:'Metabolic engineering',model:{metabolites:['M'],reactions:[{id:'r',stoichiometry:{M:-1},lower:0,upper:10}],product:'r',constraints:[{coefficients:{r:1},op:'<=',rhs:4}]},select:[['Original reaction identity','r'],['Original constraint occurrence','0']],fieldLabel:'Constraint reaction coefficient draft',original:'1',next:'2',token:'"coefficients":{"r":1}',replacement:'"coefficients":{"r":2}'},
  {name:'sequencing objective weight',command:'Sequencing strategy',model:{individuals:[{id:'p',variants:{v:0.2}}],weights:{v:1}},select:[['Original sequencing variant identity','v']],fieldLabel:'Variant objective weight draft',original:'1',next:'2',token:'"weights":{"v":1}',replacement:'"weights":{"v":2}'},
  {name:'sequencing original coverage',command:'Sequencing strategy',model:{individuals:[{id:'p',variants:{v:0.2}}],weights:{v:1},requiredCoverage:{v:0.3},coverage:{v:9},targets:[{id:'v',coverage:0.2}]},select:[['Original sequencing variant identity','v'],['Original coverage declaration field','requiredCoverage'],['Original coverage assertion occurrence',JSON.stringify([null,'v'])]],fieldLabel:'Minimum expected observations draft',original:'0.3',next:'0.4',token:'"requiredCoverage":{"v":0.3}',replacement:'"requiredCoverage":{"v":0.4}'},
];
for(const layout of ['studio','immersive'])for(const scenario of cases)test(`${layout}: ${scenario.name} owns Enter and Escape without scientific execution`,async({page})=>{
  const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
  let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED specialized numeric keyboard'}}));
  work=(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'keyboard',start:0,sequence:'AACCGG',source:'SIMULATED',tracks:[]}}}).then(json)).workspace;
  await page.addInitScript(({actor,id,layout})=>{
    localStorage.setItem('biolens:hints-dismissed','1');
    localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
    localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
    localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));
  },{actor:user.id,id:work.id,layout});
  let scienceRequests=0,pageErrors=0;
  page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/optimize/'))scienceRequests++;});
  page.on('pageerror',()=>pageErrors++);
  await page.goto('/');
  await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);
  await expect(page.locator('.scene canvas').first()).toHaveAttribute('data-interaction-ready','true');
  await invokeWorkspaceCommand(page,scenario.command);
  const panel=page.locator('section.optimization'),editor=panel.locator('#solver-input');
  const raw=JSON.stringify(scenario.model).slice(0,-1)+',"unknown":900719925474099312345,"duplicate":1,"duplicate":2}';
  await editor.fill(raw);
  if(scenario.open){const disclosure=panel.locator(scenario.open);await expect(disclosure).not.toHaveAttribute('open','');await disclosure.locator(':scope > summary').click();await expect(disclosure).toHaveAttribute('open','');}
  for(const [label,value] of scenario.select??[])await panel.getByRole('combobox',{name:label,exact:true}).selectOption(value);
  const field=scenario.field?panel.locator(scenario.field):panel.getByRole('textbox',{name:scenario.fieldLabel,exact:true});
  await expect(field).toHaveValue(scenario.original);
  await field.fill(scenario.next);
  await field.press('Escape');
  await expect(field).toHaveValue(scenario.original);
  await expect(editor).toHaveValue(raw);
  await field.fill('-');
  await field.press('Enter');
  await expect(field).toHaveValue('-');
  await expect(editor).toHaveValue(raw);
  await field.press('Escape');
  await field.fill(scenario.next);
  await field.press('Control+Enter');
  await expect(editor).toHaveValue(raw);
  await field.press('Enter');
  await expect(editor).toHaveValue(raw.replace(scenario.token,scenario.replacement));
  expect(scienceRequests).toBe(0);
  expect(pageErrors).toBe(0);
});
