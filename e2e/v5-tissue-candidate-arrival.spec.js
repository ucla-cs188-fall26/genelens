import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

// Actual App/commands/DOM; explicitly SIMULATED controlled workspace/data reads.
// No solver/provider/server mutation is authorized. Browser execution root-owned.
function arrivalGeometry(node){
 const doc=node.ownerDocument,win=doc.defaultView,rect=node.getBoundingClientRect();
 let left=0,top=0,right=win.innerWidth,bottom=win.innerHeight;
 for(let parent=node.parentElement;parent;parent=parent.parentElement){
  const style=win.getComputedStyle(parent),bounds=parent.getBoundingClientRect();
  if(/^(auto|scroll|hidden|clip)$/.test(style.overflowX)){left=Math.max(left,bounds.left+parent.clientLeft);right=Math.min(right,bounds.left+parent.clientLeft+parent.clientWidth);}
  if(/^(auto|scroll|hidden|clip)$/.test(style.overflowY)){top=Math.max(top,bounds.top+parent.clientTop);bottom=Math.min(bottom,bounds.top+parent.clientTop+parent.clientHeight);}
 }
 const x=rect.left+rect.width/2,y=rect.top+rect.height/2,hit=doc.elementFromPoint(x,y);
 return {fullyInside:rect.width>0&&rect.height>0&&rect.left>=left&&rect.right<=right&&rect.top>=top&&rect.bottom<=bottom,occlusionFree:hit===node||node.contains(hit),focused:doc.activeElement===node,rect:{left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom},clip:{left,top,right,bottom}};
}

for(const layout of ['studio','immersive'])test(`${layout}: explicit tail candidate inspection arrives at its visible field without changing the dataset`,async({page},testInfo)=>{
 const user={id:'SIMULATED-tissue-arrival-'+layout,name:'SIMULATED Tissue preparation actor',guest:false};
 const initial=applyAction(initialState(),{id:'SIMULATED-load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-tissue-arrival',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED',tracks:[]}});
 const work={id:'SIMULATED-tissue-arrival-'+layout,name:'SIMULATED candidate arrival',owner:user.id,members:[user.id],roles:{[user.id]:'owner'},initial,state:structuredClone(initial),revision:0,events:[]},canonical=structuredClone(work);
 const genes=Array.from({length:51},(_,index)=>({gene:'SIMULATED-G'+(index+1),prior:0.001}));
 const input={patient:{candidate_genes:[{gene:'SIMULATED-shadow',prior:1}],budget:1500},config:{candidate_genes:genes,tissues:[{name:'blood',feasible:true}],budget:2000.5},expression:genes.map(gene=>({gene:gene.gene,tissue:'blood',median_TPM:1,source:'SIMULATED declared fixture observation'})),unknown:'LARGE_UNKNOWN'};
 const raw=JSON.stringify(input).replace('"LARGE_UNKNOWN"','900719925474099312345');
 const inputKey='biolens:tool-draft:v2:'+JSON.stringify([user.id,work.id,'research:tool:tissue','input']),kindKey='biolens:tool-draft:v2:'+JSON.stringify([user.id,work.id,'research','kind']);
 const writes=[],unknown=[],errors=[];let overflow=false,geometry=null,phase='setup';
 const keep=(rows,value)=>{if(rows.length>=48)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout,inputKey,kindKey,raw})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
  localStorage.setItem(inputKey,JSON.stringify({version:2,value:raw}));localStorage.setItem(kindKey,JSON.stringify({version:2,value:'tissue'}));
 },{actor:user.id,id:work.id,layout,inputKey,kindKey,raw});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){
   const body=Buffer.from(request.postData()||''),complete=body.length<=1024,text=body.subarray(0,1024).toString('utf8');let action=null;
   if(complete)try{action=JSON.parse(text);}catch{}
   keep(writes,{phase,path,method:request.method(),bodyBytes:body.length,bodyTruncated:!complete,body:text,action});
   return route.fulfill({status:400,json:{error:'Candidate inspection and local drafts authorize no server mutation'}});
  }
  let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path==='/api/research/artifacts'||path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared Tissue arrival fixture read'}});}
  return route.fulfill({json:value});
 });
 try{
  phase='page-load';await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  phase='open-research-command';
  await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill('Tissue & depth design');await palette.getByRole('button',{name:'Tissue & depth design',exact:true}).click();await expect(palette).toHaveCount(0);
  const editor=page.locator('#research-input'),panel=page.locator('section.optimization').filter({has:editor});await expect(editor).toHaveValue(raw);
  phase='candidate-page';await panel.getByRole('button',{name:'Next candidateGenes page',exact:true}).click();phase='candidate-inspect';await panel.getByRole('button',{name:'Inspect candidate row 51',exact:true}).click();
  const detail=panel.getByRole('group',{name:'Original candidate editor',exact:true}),gene=detail.locator('[data-tissue-candidate-field="gene"]');await expect(gene).toHaveValue('SIMULATED-G51');await expect(detail).toContainText('Original candidate row 51');await expect(detail).toContainText('config.candidate_genes');
  phase='arrival-geometry';await expect.poll(async()=>{geometry=await gene.evaluate(arrivalGeometry);return {fullyInside:geometry.fullyInside,occlusionFree:geometry.occlusionFree};}).toEqual({fullyInside:true,occlusionFree:true});
  await expect(gene).toBeFocused();
  phase='native-tab';for(let step=0;step<4;step++)await page.keyboard.press('Tab');
  const minimum=detail.locator('[data-tissue-candidate-field="min_reads"]');await expect(minimum).toBeFocused();phase='raw-draft';await page.keyboard.insertText('1e-');await expect(minimum).toHaveValue('1e-');
  await expect(panel.getByRole('button',{name:'Run research model',exact:true})).toBeDisabled();phase='refused-close';await panel.getByRole('button',{name:'Close candidate',exact:true}).click();await expect(minimum).toHaveValue('1e-');
  phase='raw-revert';await minimum.click();await page.keyboard.press('Escape');await expect(minimum).toHaveValue('');await expect(panel.getByRole('button',{name:'Run research model',exact:true})).toBeEnabled();phase='final-checks';
  await expect(editor).toHaveValue(raw);expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).value,inputKey)).toBe(raw);
  expect(work).toEqual(canonical);expect(writes).toEqual([]);expect(errors).toEqual([]);expect(unknown).toEqual([]);expect(overflow).toBe(false);
 }finally{
  await testInfo.attach('bounded-tissue-arrival-ledger',{body:JSON.stringify({layout,phase,geometry,writes,unknown,errors,overflow,rows:genes.length,source:'SIMULATED controlled API; no model execution'}),contentType:'application/json'});
 }
});
