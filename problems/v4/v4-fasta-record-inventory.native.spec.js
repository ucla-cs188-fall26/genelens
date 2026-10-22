// Prospective native fixture OUTSIDE e2e/ and default discovery. UNRUN.
// Real server/importer; synthetic named DNA. Descriptions are PRE-import proof.
import {test,expect} from '@playwright/test';

const records=Array.from({length:51},(_,index)=>({
  id:`SIMULATED_roster_record_${String(index+1).padStart(2,'0')}`,
  description:`SIMULATED description ${index+1}; source record only, no genomic placement`,
  sequence:'ACGT'.repeat(index%5+1)+'NRYSWKMBDHV'+'A'.repeat(index)
}));
const text=records.map(record=>`>${record.id} ${record.description}\n${record.sequence}`).join('\n');
const rowText=(record,index)=>`Record ${index+1} · ${record.id} · ${record.sequence.length} bases · ${record.description}`;

async function json(response){
  expect(response.ok(),await response.text()).toBeTruthy();
  return response.json();
}

for(const layout of ['Studio','Immersive']){
  test(`${layout}: named51 FASTA roster pages precede one complete separate-document import`,async({page},testInfo)=>{
    const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
    const created=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED preserved original construct'}}));
    await json(await page.request.post(`/api/workspaces/${created.id}/events`,{data:{
      id:crypto.randomUUID(),revision:created.revision,type:'load',
      payload:{genome:'custom',chrom:'original_construct',start:20,sequence:'ACGTRYN'.repeat(12),source:'SIMULATED',tracks:[]}
    }}));
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(identity=>{
      localStorage.setItem('biolens:hints-dismissed','1');
      localStorage.setItem('biolens:resume:'+identity.user,JSON.stringify({workspaceId:identity.workspace}));
    },{user:user.id,workspace:created.id});
    await page.goto('/');
    await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
    await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
    await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();
    await page.getByRole('button',{name:'Import sequence, tracks or project',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Import into BioLens',exact:true});
    await expect(dialog).toBeVisible();
    const initial=await json(await page.request.get(`/api/workspaces/${created.id}`));
    const priorList=await json(await page.request.get('/api/workspaces'));
    expect(Array.isArray(priorList)).toBeTruthy();
    const priorIds=new Set(priorList.map(workspace=>workspace.id));
    const posts=[];let postOverflow=false;
    const observe=request=>{
      if(request.method()!=='POST')return;
      if(posts.length>=128){postOverflow=true;return;}
      posts.push({path:new URL(request.url()).pathname,body:request.postDataJSON()});
    };
    page.on('request',observe);
    try{
      await dialog.getByRole('textbox',{name:'Import content',exact:true}).fill(text);
      await expect(dialog.getByRole('combobox',{name:'Import format',exact:true})).toHaveValue('auto');
      const inventory=dialog.getByRole('region',{name:'FASTA record inventory',exact:true});
      await expect(inventory).toBeVisible();
      await expect(inventory).toContainText('All 51 named FASTA records will create 51 separate custom workspaces.');
      await expect(inventory).toContainText('Showing 1–50 of 51 named records. Page 1 of 2.');
      await expect(inventory.locator('li')).toHaveCount(50);
      for(let index=0;index<50;index++)await expect(inventory.locator('li').nth(index)).toHaveText(rowText(records[index],index));
      const next=inventory.getByRole('button',{name:'Next FASTA records',exact:true});
      const previous=inventory.getByRole('button',{name:'Previous FASTA records',exact:true});
      await expect(previous).toBeDisabled();await next.focus();await next.press('Space');
      await expect(inventory).toContainText('Showing 51–51 of 51 named records. Page 2 of 2.');
      await expect(inventory.locator('ol')).toHaveAttribute('start','51');
      await expect(inventory.locator('li')).toHaveCount(1);
      await expect(inventory.locator('li')).toHaveText(rowText(records[50],50));
      await expect(next).toBeDisabled();await previous.focus();await previous.press('Enter');
      await expect(inventory.locator('li')).toHaveCount(50);
      await expect(inventory.locator('li').first()).toHaveText(rowText(records[0],0));
      await next.focus();await next.press('Enter');
      await expect(inventory.locator('li')).toHaveText(rowText(records[50],50));
      await expect(dialog.getByRole('textbox',{name:'Import content',exact:true})).toHaveValue(text);
      expect(posts).toEqual([]);
      expect((await json(await page.request.get(`/api/workspaces/${created.id}`))).state).toEqual(initial.state);
      expect((await json(await page.request.get('/api/workspaces'))).map(workspace=>workspace.id).sort()).toEqual([...priorIds].sort());

      // ONE native activation while page2 is displayed still imports ALL51.
      const importButton=dialog.getByRole('button',{name:'Import previewed data',exact:true});
      await expect(importButton).toBeEnabled();await importButton.focus();await importButton.press('Enter');
      await expect(dialog).toHaveCount(0);
      const currentList=await json(await page.request.get('/api/workspaces'));
      const added=currentList.filter(workspace=>!priorIds.has(workspace.id));
      expect(added).toHaveLength(51);expect(currentList).toHaveLength(priorList.length+51);
      expect(new Set(added.map(workspace=>workspace.id)).size).toBe(51);
      expect(added.map(workspace=>workspace.name).sort()).toEqual(records.map(record=>record.id).sort());
      expect(postOverflow).toBe(false);
      const creates=posts.filter(item=>item.path==='/api/workspaces');
      const loads=posts.filter(item=>/^\/api\/workspaces\/[^/]+\/events$/.test(item.path));
      expect(posts).toHaveLength(102);expect(creates).toHaveLength(51);expect(loads).toHaveLength(51);
      expect(creates.map(item=>item.body)).toEqual(records.map(record=>({name:record.id})));
      const evidence=[];
      for(let index=0;index<records.length;index++){
        const record=records[index],summary=added.find(workspace=>workspace.name===record.id);
        const saved=await json(await page.request.get(`/api/workspaces/${summary.id}`));
        expect(saved.state.name).toBe(record.id);expect(saved.state.genome).toBe('custom');
        expect(saved.state.chrom).toBe(record.id);expect(saved.state.start).toBe(0);
        expect(saved.state.end).toBe(record.sequence.length);
        expect(saved.state.sequence).toBe(record.sequence);expect(saved.state.reference).toBe(record.sequence);
        expect(saved.state.source).toBe('Custom sequence');expect(saved.state.sourceManifest).toBeNull();
        expect(saved.state.tracks).toEqual([]);expect(saved.state.annotations).toEqual([]);
        expect(saved.events).toHaveLength(1);
        const event=saved.events[0],request=loads[index];
        expect(event.type).toBe('load');expect(event.userId).toBe(user.id);expect(event.revision).toBe(1);
        expect(request.path).toBe(`/api/workspaces/${saved.id}/events`);
        expect(request.body).toEqual({id:event.id,revision:0,type:'load',payload:{genome:'custom',chrom:record.id,start:0,sequence:record.sequence,source:'FASTA import',tracks:[]}});
        expect(event.payload.source).toBe('Custom sequence');expect(event.payload.sequence).toBe(record.sequence);
        evidence.push({ordinal:index+1,recordId:record.id,workspaceId:saved.id,length:record.sequence.length,canonicalSource:saved.state.source,eventId:event.id});
      }
      const original=await json(await page.request.get(`/api/workspaces/${created.id}`));
      expect(original.state).toEqual(initial.state);expect(original.events).toEqual(initial.events);
      expect(errors).toEqual([]);
      await testInfo.attach('named-fasta-source-and-document-scope',{body:JSON.stringify({synthetic:true,layout,stagedDescriptionsVerified:51,durableDescriptionsClaimed:false,importActivations:1,documents:evidence,originalWorkspaceId:created.id,existingConstructUnchanged:true}),contentType:'application/json'});
    }finally{page.off('request',observe);}
  });
}
