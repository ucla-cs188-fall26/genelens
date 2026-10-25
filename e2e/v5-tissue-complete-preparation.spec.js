import {test,expect} from '@playwright/test';
import {createHash} from 'node:crypto';
import {initialState,applyAction} from '../shared/model.js';

// Actual App/commands/native controls. Explicit SIMULATED API and private-v2
// input fixture; no model/provider execution. Browser launch is root-owned.
function arrivalGeometry(node){
 const doc=node.ownerDocument,win=doc.defaultView,rect=node.getBoundingClientRect();let left=0,top=0,right=win.innerWidth,bottom=win.innerHeight;
 for(let parent=node.parentElement;parent;parent=parent.parentElement){const style=win.getComputedStyle(parent),bounds=parent.getBoundingClientRect();if(/^(auto|scroll|hidden|clip)$/.test(style.overflowX)){left=Math.max(left,bounds.left+parent.clientLeft);right=Math.min(right,bounds.left+parent.clientLeft+parent.clientWidth);}if(/^(auto|scroll|hidden|clip)$/.test(style.overflowY)){top=Math.max(top,bounds.top+parent.clientTop);bottom=Math.min(bottom,bounds.top+parent.clientTop+parent.clientHeight);}}
 const hit=doc.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
 return {fullyInside:rect.width>0&&rect.height>0&&rect.left>=left&&rect.right<=right&&rect.top>=top&&rect.bottom<=bottom,occlusionFree:hit===node||node.contains(hit),focused:doc.activeElement===node,rect:{left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom},clip:{left,top,right,bottom}};
}
const replaceOnce=(text,before,after)=>{expect(text.split(before).length,'independent literal expected edit occurrence').toBe(2);return text.replace(before,after);};
async function typeText(page,field,text){await field.click();await page.keyboard.press('Control+a');await page.keyboard.insertText(text);}

for(const layout of ['studio','immersive'])for(const workflow of ['model','tissues','expression'])test(`${layout}: complete Tissue ${workflow} preparation retains original source without model submission`,async({page},testInfo)=>{
 const actor={id:`SIMULATED-tissue-${workflow}-${layout}`,name:'SIMULATED complete Tissue actor',guest:false};
 const initial=applyAction(initialState(),{id:'SIMULATED-load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-complete-tissue',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED',tracks:[]}});
 const work={id:`SIMULATED-tissue-${workflow}-${layout}`,name:'SIMULATED complete Tissue preparation',owner:actor.id,members:[actor.id],roles:{[actor.id]:'owner'},initial,state:structuredClone(initial),revision:0,events:[]},canonical=structuredClone(work);
 const tissues=Array.from({length:51},(_,index)=>({name:`SIMULATED-T${index+1}`,feasible:true,clinical_risk:1}));
 const observations=tissues.map(row=>({gene:'SIMULATED-G',tissue:row.name,median_TPM:1,...(workflow==='expression'?{expression_variability:0.2}:{}),source:'SIMULATED declared fixture observation'}));
 const input={patient:{candidate_genes:[{gene:'SIMULATED-G',prior:0.1}],tissues:[{name:'SIMULATED-shadow'}],dispersion:9},config:{tissues,dispersion:'LEXICAL_DISPERSION'},expression:observations,method:'exact',unknown:'LARGE_UNKNOWN'};
 const raw=JSON.stringify(input).replace('"LEXICAL_DISPERSION"','5e0').replace('"LARGE_UNKNOWN"','900719925474099312345');let expectedRaw=raw,phase='boot',overflow=false;
 const inputKey='biolens:tool-draft:v2:'+JSON.stringify([actor.id,work.id,'research:tool:tissue','input']),kindKey='biolens:tool-draft:v2:'+JSON.stringify([actor.id,work.id,'research','kind']);
 const writes=[],unknown=[],errors=[],geometry=[];const keep=(rows,value)=>{if(rows.length>=48)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout,inputKey,kindKey,raw})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
  localStorage.setItem(inputKey,JSON.stringify({version:2,value:raw}));localStorage.setItem(kindKey,JSON.stringify({version:2,value:'tissue'}));
 },{actor:actor.id,id:work.id,layout,inputKey,kindKey,raw});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,1024)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){const body=request.postData()||'',bytes=Buffer.from(body);keep(writes,{phase,path,method:request.method(),bodyBytes:bytes.length,body:bytes.length<=1024?body:null,prefixBase64:bytes.subarray(0,1024).toString('base64'),bodySha256:createHash('sha256').update(bytes).digest('hex'),partial:bytes.length>1024});return route.fulfill({status:400,json:{error:'Local preparation authorizes no server mutation'}});}
  let value;if(path==='/api/auth/me')value={user:actor};else if(path==='/api/workspaces')value=[work];else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path==='/api/research/artifacts'||path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};else{keep(unknown,{phase,path});return route.fulfill({status:404,json:{error:'Undeclared complete Tissue fixture read'}});}
  return route.fulfill({json:value});
 });
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');phase='open';
  await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill('Tissue & depth design');await palette.getByRole('button',{name:'Tissue & depth design',exact:true}).click();await expect(palette).toHaveCount(0);
  const editor=page.locator('#research-input'),panel=page.locator('section.optimization').filter({has:editor}),run=panel.getByRole('button',{name:'Run research model',exact:true});await expect(editor).toHaveValue(raw);phase='prepare';
  if(workflow==='model'){
   await panel.getByText('More model assumptions',{exact:true}).click();const field=key=>panel.locator(`[data-tissue-field="${key}"]`),depth=field('depth_options');await expect(depth).toHaveValue('');
   await typeText(page,depth,'[30,');await expect(run).toBeDisabled();await typeText(page,field('dispersion'),'4.5');await page.keyboard.press('Enter');expectedRaw=replaceOnce(expectedRaw,'"dispersion":5e0','"dispersion":4.5');await expect(depth).toHaveValue('[30,');await expect(editor).toHaveValue(expectedRaw);
   await depth.click();await page.keyboard.press('Escape');await expect(depth).toHaveValue('');await expect(run).toBeEnabled();await field('$method').selectOption('greedy');expectedRaw=replaceOnce(expectedRaw,'"method":"exact"','"method":"greedy"');await expect(editor).toHaveValue(expectedRaw);expect(JSON.parse(expectedRaw).patient.dispersion).toBe(9);expect(Object.hasOwn(JSON.parse(expectedRaw).config,'depth_options')).toBe(false);
  }else{
   const kind=workflow==='tissues'?'tissue':'expression';await panel.getByRole('button',{name:`Next ${workflow} page`,exact:true}).click();await panel.getByRole('button',{name:`Inspect ${kind} row 51`,exact:true}).click();const detail=panel.getByRole('group',{name:`Original ${kind} editor`,exact:true}),attribute=kind==='tissue'?'data-tissue-option-field':'data-tissue-expression-field',field=key=>detail.locator(`[${attribute}="${key}"]`),first=field(kind==='tissue'?'name':'gene');await expect(first).toHaveValue(kind==='tissue'?'SIMULATED-T51':'SIMULATED-G');
   await expect.poll(async()=>{const value=await first.evaluate(arrivalGeometry);geometry.push(value);if(geometry.length>48){overflow=true;geometry.shift();}return {fullyInside:value.fullyInside,occlusionFree:value.occlusionFree};}).toEqual({fullyInside:true,occlusionFree:true});await expect(first).toBeFocused();
   const pending=field(kind==='tissue'?'turnaround':'expression_variability');await typeText(page,pending,'1e-');await expect(run).toBeDisabled();await panel.getByRole('button',{name:`Close ${kind}`,exact:true}).click();await expect(pending).toHaveValue('1e-');await panel.getByRole('button',{name:'Inspect candidate row 1',exact:true}).click();await expect(pending).toHaveValue('1e-');await pending.click();await page.keyboard.press('Escape');await expect(run).toBeEnabled();
   if(kind==='tissue'){
    await field('feasible').selectOption('false');expectedRaw=replaceOnce(expectedRaw,'"name":"SIMULATED-T51","feasible":true','"name":"SIMULATED-T51","feasible":false');await typeText(page,field('clinical_risk'),'0.125');await page.keyboard.press('Enter');expectedRaw=replaceOnce(expectedRaw,'"name":"SIMULATED-T51","feasible":false,"clinical_risk":1','"name":"SIMULATED-T51","feasible":false,"clinical_risk":0.125');
    await typeText(page,first,'SIMULATED-renamed');await page.keyboard.press('Enter');await expect(panel.getByRole('group',{name:'Tissue change review',exact:true})).toContainText('Supplied expression records remain unchanged');await panel.getByRole('button',{name:'Cancel change and revert tissue draft',exact:true}).click();await expect(first).toHaveValue('SIMULATED-T51');
   }else{
    await typeText(page,field('median_TPM'),'0.125');await page.keyboard.press('Enter');expectedRaw=replaceOnce(expectedRaw,'"tissue":"SIMULATED-T51","median_TPM":1','"tissue":"SIMULATED-T51","median_TPM":0.125');await expect(field('source')).toHaveValue('SIMULATED declared fixture observation');
    await panel.getByRole('button',{name:'Add supplied expression',exact:true}).click();const adding=panel.getByRole('group',{name:'New supplied expression',exact:true}),fresh=key=>adding.locator(`[data-tissue-new-field="${key}"]`);
    for(const key of ['gene','tissue','median_TPM','expression_variability'])await expect(fresh(key).locator('..')).toContainText('(required)');await expect(fresh('source').locator('..')).toContainText('(optional)');
    for(const [key,value]of [['gene','SIMULATED-NEW'],['tissue','SIMULATED-T1'],['median_TPM','0.25'],['expression_variability','0.1']])await typeText(page,fresh(key),value);await panel.getByRole('button',{name:'Review supplied expression',exact:true}).click();await expect(panel.getByRole('group',{name:'Expression change review',exact:true})).toBeVisible();await panel.getByRole('button',{name:'Confirm expression change',exact:true}).click();
    const supplied={gene:'SIMULATED-NEW',tissue:'SIMULATED-T1',median_TPM:0.25,expression_variability:0.1};expectedRaw=replaceOnce(expectedRaw,'],"method":"exact"',','+JSON.stringify(supplied)+'],"method":"exact"');expect(Object.hasOwn(supplied,'source')).toBe(false);
   }
  }
  phase='assert';await expect(editor).toHaveValue(expectedRaw);expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).value,inputKey)).toBe(expectedRaw);expect(expectedRaw).toContain('900719925474099312345');expect(work).toEqual(canonical);expect(writes).toEqual([]);expect(unknown).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-complete-tissue-preparation',{body:JSON.stringify({layout,workflow,phase,geometry,writes,unknown,errors,overflow,originalInputBytes:Buffer.byteLength(raw),expectedInputSha256:createHash('sha256').update(expectedRaw).digest('hex'),source:'SIMULATED controlled API; no model or provider execution'}),contentType:'application/json'});}
});
