import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const cases=[
 ['Codon optimization',{protein:'MA',sequence:'',geneticCode:1,gcMin:0,gcMax:1},'Minimum codon GC fraction','0.2','"gcMin":0','"gcMin":0.2'],
 ['Genome assembly',{reads:['ACGT','GTAA'],minOverlap:1},'Minimum read overlap','2','"minOverlap":1','"minOverlap":2'],
 ['Haplotype assembly',{loci:3,ploidy:2,reads:['01-','011']},'Ploidy','3','"ploidy":2','"ploidy":3'],
 ['Genetic cross planner',{target:'11',maxCrosses:1,parents:[{id:'SIMULATED-parent',haplotypes:['00','11']}]},'Maximum crosses','2','"maxCrosses":1','"maxCrosses":2'],
 ['Gene knockout selection',{genes:[{id:'SIMULATED-gene',cost:1}],pathways:[]},'Gene knockout cost','2','"cost":1','"cost":2'],
 ['Metabolic engineering',{product:'SIMULATED-reaction',reactions:[{id:'SIMULATED-reaction',lower:0,upper:10,stoichiometry:{M:1}}]},'Minimum reaction flux','-1','"lower":0','"lower":-1'],
];
for(const layout of ['studio','immersive'])for(const [mode,model,label,value,before,after]of cases)test(`${layout}: ${mode} edits original preparation without submitting`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED optimizer preparation'}}));
 work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-optimizer-preparation',start:100,sequence:'AACCGGTTAACC',source:'SIMULATED',tracks:[]}}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 const runs=[],errors=[];let overflow=false;
 page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/optimize/')){if(runs.length>=8)overflow=true;else runs.push(new URL(request.url()).pathname);}});
 page.on('pageerror',error=>{if(errors.length>=16)overflow=true;else errors.push(error.message);});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await invokeWorkspaceCommand(page,mode);
 const fields=page.getByRole('group',{name:'Structured optimizer preparation',exact:true}),editor=page.locator('#solver-input');await expect(fields).toBeVisible();
 const raw=JSON.stringify(model).slice(0,-1)+', "unknown":{"large":900719925474099312345,"same":1,"same":2} }';await editor.fill(raw);await expect(editor).toHaveValue(raw);
 const field=fields.getByRole('textbox',{name:label,exact:true}),update=fields.getByRole('button',{name:'Update '+label.toLowerCase(),exact:true});
 await field.fill('-');await update.click();await expect(fields.getByRole('alert')).toContainText('Finish a numeric draft');await expect(editor).toHaveValue(raw);
 await field.fill(value);await expect(editor).toHaveValue(raw);await update.click();await expect(editor).toHaveValue(raw.replace(before,after));
 expect(runs).toEqual([]);const final=await json(await page.request.get(`/api/workspaces/${work.id}`));for(const key of ['sequence','reference','sequenceRevision','annotations'])expect(final.state[key]).toEqual(work.state[key]);
 expect(final.events.filter(event=>event.type==='analysis'||event.type==='edit')).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
 await testInfo.attach('bounded-original-optimizer-preparation',{body:JSON.stringify({layout,mode,workspaceId:work.id,runs,errors,overflow}),contentType:'application/json'});
});
