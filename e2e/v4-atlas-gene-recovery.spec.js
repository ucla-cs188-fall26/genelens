import {test,expect} from '@playwright/test';

const chromosomes=[{name:'chr1',size:10000000},{name:'chr2',size:12000000}];
const overview=chrom=>({genome:'hg38',chrom,size:chromosomes.find(row=>row.name===chrom).size,track:{id:'SIMULATED-genes',label:'SIMULATED declared annotation'},genes:[{id:`SIMULATED-${chrom}`,name:`SIMULATED_${chrom}`,start:3000000,end:7000000,strand:'+'}],bins:[],truncated:false,warnings:[]});
// Real workspace/renderer/retry control, synthetic GET annotation metadata.
// No picks, camera mutation, scientific job or biological validation claim.
for(const layout of ['studio','immersive'])test(`${layout}: failed atlas gene metadata retries only its chromosome while preserving ready sibling and working DNA`,async({page},testInfo)=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();const create=await page.request.post('/api/workspaces',{data:{name:`SIMULATED atlas retry ${layout}`}});expect(create.ok()).toBeTruthy();let work=await create.json();
 // Imported/simulated working DNA stays custom. A separate real browse event
 // selects reference metadata without impersonating a trusted reference load.
 for(const [type,payload]of [['load',{genome:'custom',chrom:'SIMULATED-construct-A',start:1000,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[]}],['browse',{genome:'hg38',chrom:'chr1',start:0,end:10000000,view:{center:5000000,span:20000000,sceneLevel:'genome',dockOpen:false,camera:null}}]]){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
 expect(work.state).toMatchObject({genome:'custom',chrom:'SIMULATED-construct-A',start:1000,source:'SIMULATED',sequence:'ACGT'.repeat(30),browseLocation:{genome:'hg38',chrom:'chr1',start:0,end:10000000}});
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBeTruthy();return response.json();};
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
 const calls=[],posts=[],errors=[];let release,overflow=false;const gate=new Promise(resolve=>release=resolve);
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'){if(posts.length<16)posts.push(new URL(request.url()).pathname);else overflow=true;}});
 await page.route('**/api/organisms',route=>route.fulfill({json:[{id:'hg38',name:'Human'}]}));
 await page.route('**/api/genome/hg38/chromosomes',route=>route.fulfill({json:chromosomes}));
 await page.route('**/api/genome/hg38/chromosome-overview?*',async route=>{
  expect(route.request().method()).toBe('GET');const url=new URL(route.request().url()),chrom=url.searchParams.get('chrom');expect(['chr1','chr2']).toContain(chrom);if(calls.length>=8){overflow=true;return route.fulfill({status:500,json:{error:'Unexpected request count'}});}calls.push({assembly:'hg38',chrom});
  const count=calls.filter(call=>call.chrom===chrom).length;
  if(chrom==='chr1'&&count===1)return route.fulfill({status:503,json:{error:'SIMULATED temporary annotation outage'}});
  if(chrom==='chr1'){expect(count).toBe(2);await gate;}else expect(count).toBe(1);
  return route.fulfill({json:overview(chrom)});
 });
 try{
  await page.goto('/');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  const failed=page.getByRole('button',{name:'Select chr1',exact:true}),sibling=page.getByRole('button',{name:'Select chr2',exact:true}),retry=page.getByRole('button',{name:'Retry genes for chr1',exact:true});await expect(failed).toContainText('Genes unavailable');await expect(sibling).toContainText('1 gene regions');await expect(retry).toBeVisible();expect(calls).toHaveLength(2);expect(calls.filter(call=>call.chrom==='chr2')).toHaveLength(1);
  const before=await read(),siblingText=await sibling.innerText(),pose=async()=>canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const snapshot=detail.snapshot;if(!snapshot)throw Error('Actual camera snapshot unavailable');return {position:snapshot.position,quaternion:snapshot.quaternion,target:snapshot.target,projection:snapshot.projectionMatrix};}),cameraBefore=await pose();
  await retry.focus();await retry.press('Enter');await expect.poll(()=>calls.length).toBe(3);await expect(failed).toContainText('Loading genes');await expect(retry).toHaveCount(0);await expect(sibling).toHaveText(siblingText,{useInnerText:true});expect(calls.filter(call=>call.chrom==='chr2')).toHaveLength(1);expect(await pose()).toEqual(cameraBefore);
  release();await expect(failed).toContainText('1 gene regions');await expect(retry).toHaveCount(0);await expect(sibling).toHaveText(siblingText,{useInnerText:true});expect(calls).toEqual([{assembly:'hg38',chrom:'chr1'},{assembly:'hg38',chrom:'chr2'},{assembly:'hg38',chrom:'chr1'}]);expect(await pose()).toEqual(cameraBefore);
  const after=await read();expect(after.state).toEqual(before.state);expect(after.events).toEqual(before.events);expect(after.state).toMatchObject({genome:'custom',chrom:'SIMULATED-construct-A',start:1000,source:'SIMULATED',browseLocation:{genome:'hg38',chrom:'chr1',start:0,end:10000000}});expect(after.state.sequenceRevision).toEqual(before.state.sequenceRevision);expect(after.state.view.sceneLevel).toBe('genome');expect(after.state.sequence).toBe('ACGT'.repeat(30));expect(posts).toEqual([]);expect(overflow).toBe(false);expect(errors).toEqual([]);
  await testInfo.attach('atlas-gene-recovery',{body:JSON.stringify({layout,source:'SIMULATED hg38 chromosome-specific annotation GET',calls,siblingText,cameraBefore,cameraAfter:await pose(),posts,errors,scope:'Native explicit same-owner retry only; no navigation, provider certification or genome-wide completeness claim'},null,2),contentType:'application/json'});
 }finally{release();}
});
