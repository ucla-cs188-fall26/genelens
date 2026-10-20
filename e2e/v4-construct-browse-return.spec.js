import {test,expect} from '@playwright/test';
import {applyAction} from '../shared/model.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {validateProjectBundle} from '../shared/import-format.js';

// A02: real auth/import/event persistence and user editing. Only external genome
// transport is synthetic; this does not claim retrieval of real hg38 sequence.
for(const layout of ['Studio','Immersive'])test(`${layout}: edit and annotate A, search B, return to exact working A`,async({page})=>{
  test.setTimeout(90000);
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBe(true);const {user}=await auth.json();
  const created=await page.request.post('/api/workspaces',{data:{name:`A02 synthetic reference ${layout}`}});expect(created.ok()).toBe(true);let work=await created.json();
  const original='ACGT'.repeat(30),edited='T'+original.slice(1);
  const load={id:crypto.randomUUID(),revision:++work.revision,userId:user.id,time:Date.now(),type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:original,source:'UCSC',tracks:[]}};
  work.state=applyAction(work.state,load);work.events.push(load);
  const archive=await createProjectArchive(work);validateProjectBundle(archive);expect(await verifyProjectArchive(archive)).toBe(true);
  const imported=await page.request.post('/api/workspaces/import',{data:archive});expect(imported.ok(),await imported.text()).toBe(true);work=await imported.json();
  const view=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'view',payload:{center:1060,span:120,sceneLevel:'sequence',dockOpen:true,camera:null,reducedMotion:true}}});expect(view.ok(),await view.text()).toBe(true);
  const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBe(true);return response.json();};
  const errors=[],scientific=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/api\/.*(?:optimize|research|train|generate|alphafold|similarity)/.test(new URL(request.url()).pathname))scientific.push(request.url());});
  await page.route('**/api/organisms',route=>route.fulfill({json:[{id:'hg38',name:'Synthetic reference-coordinate fixture'}]}));
  await page.route('**/api/genome/hg38/**',route=>{const url=new URL(route.request().url());let json;
    if(url.pathname.endsWith('/chromosomes'))json=[{name:'chr1',size:100000},{name:'chr2',size:100000}];
    else if(url.pathname.endsWith('/search'))json=url.searchParams.get('q')==='locusB'?[{name:'Synthetic locus B',chrom:'chr2',start:2000,end:2120}]:[{name:'Synthetic locus A',chrom:'chr1',start:1000,end:1120}];
    else if(url.pathname.endsWith('/chromosome-overview'))json={genome:'hg38',chrom:url.searchParams.get('chrom'),genes:[],bins:[]};
    else if(url.pathname.endsWith('/tracks'))json=[];
    else return route.fulfill({status:400,json:{error:'Unexpected synthetic genome endpoint'}});
    return route.fulfill({json});
  });
  await page.route('**/api/region?*',route=>{const url=new URL(route.request().url()),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));return route.fulfill({json:{genome:'hg38',chrom:url.searchParams.get('chrom'),start,end,sequence:'C'.repeat(end-start),source:'Synthetic external reference (not working DNA)',tracks:[],warnings:[]}});});
  await page.addInitScript(({userId,workspaceId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{userId:user.id,workspaceId:work.id,layout});
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(editor).toHaveValue(original);
  await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press('T');await expect.poll(async()=>(await read()).state.sequence).toBe(edited);
  await page.getByRole('button',{name:'Pin between bases',exact:true}).first().click();const tools=page.getByRole('region',{name:'Exact genomic tools'});
  await tools.getByLabel('Pin boundary',{exact:true}).fill('8');await tools.getByLabel('Genomic annotation text',{exact:true}).fill('A02 keep this exact construct note');await tools.getByRole('button',{name:'Place pin',exact:true}).click();
  await expect.poll(async()=>(await read()).state.annotations.filter(item=>item.label==='A02 keep this exact construct note').length).toBe(1);
  await page.keyboard.press('Escape');const captured=await read(),note=captured.state.annotations.find(item=>item.label==='A02 keep this exact construct note');expect(note.start).toBe(8);expect(note.end).toBe(8);
  async function browse(query,label,chrom){await page.getByRole('combobox',{name:'Search genome',exact:true}).fill(query);await page.getByRole('option').filter({hasText:label}).click();await expect.poll(async()=>(await read()).state.browseLocation?.chrom).toBe(chrom);}
  function intact(current){expect(current.id).toBe(captured.id);for(const key of ['sequence','reference','sequenceRevision','annotations','source','genome','chrom','start'])expect(current.state[key],key).toEqual(captured.state[key]);expect(current.events.filter(item=>['edit','annotation','load'].includes(item.type))).toEqual(captured.events.filter(item=>['edit','annotation','load'].includes(item.type)));}
  const originalEditor=await editor.elementHandle(),originalValue=await editor.inputValue();expect(originalValue).toBe(edited);
  await browse('locusB','Synthetic locus B','chr2');await expect(editor).toBeVisible();await expect(editor).toHaveAttribute('readonly','');await expect(editor).not.toBeEditable();await expect(editor).toHaveValue(originalValue);expect(await editor.evaluate((node,original)=>node===original,originalEditor)).toBe(true);const preview=page.getByRole('textbox',{name:'Visible reference DNA',exact:true});await expect(preview).toHaveAttribute('readonly','');await expect(preview).toHaveValue(/^C+$/);intact(await read());
  await browse('locusA','Synthetic locus A','chr1');await expect(editor).toBeVisible();await expect(editor).toBeEditable();await expect(editor).toHaveValue(edited);expect(await editor.evaluate((node,original)=>node===original,originalEditor)).toBe(true);const returned=await read();intact(returned);
  expect(returned.state.annotations.find(item=>item.id===note.id)).toEqual(note);expect(returned.events.filter(item=>item.type==='browse'&&item.revision>captured.revision).map(item=>item.payload.chrom)).toEqual(['chr2','chr1']);expect(returned.events.filter(item=>item.type==='edit')).toHaveLength(1);expect(scientific).toEqual([]);expect(errors).toEqual([]);
});
