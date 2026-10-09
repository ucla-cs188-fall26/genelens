import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {verifyProjectArchive} from '../shared/project-archive.js';

// Real worker/server/export path. This does not force React's transition to
// remain pending: deterministic precommit interleavings are mounted tests.
for(const layout of ['Studio','Immersive'])test(`${layout}: immediate ready-result archive keeps automatic identity and prediction tracks coherent`,async({page},testInfo)=>{
  const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
  let work=await(await page.request.post('/api/workspaces',{data:{name:'Automatic archive coherence'}})).json();
  const original='GAATTC'+'C'.repeat(90),stored=[{id:'preserved-zero',label:'Original zero',kind:'signal',source:'User import',status:'ready',features:[{id:'zero',start:20,end:24,value:0}]}];
  for(const [type,payload]of[['load',{genome:'custom',chrom:'automatic-archive',start:0,sequence:original,source:'SIMULATED',tracks:stored}],['view',{center:48,span:72,sceneLevel:'sequence',dockOpen:true}]]){
    const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok()).toBeTruthy();work=(await response.json()).workspace;
  }
  await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false}));},{userId:user.id,id:work.id,layout});
  const errors=[],scientific=[],observations=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/optimize\/|\/research\/|\/train$|\/generate$|\/alphafold\/(jobs|similarity)$/.test(new URL(request.url()).pathname))scientific.push(request.url());});
  const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();
  try{
    await page.goto('/');const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(editor).toHaveValue(original);
    if(!await page.getByRole('button',{name:'Close workspace controls',exact:true}).isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();
    for(const [base,expected,total]of[[null,original,1],['C','GACTTC'+'C'.repeat(90),0],['A',original,1]]){
      if(base){await editor.focus();await editor.press('Control+Home');await editor.press('ArrowRight');await editor.press('ArrowRight');await editor.press('Shift+ArrowRight');await editor.press(base);}
      await expect.poll(async()=>(await read()).state.sequence).toBe(expected);
      const current=await read();let ready;
      await expect.poll(async()=>{ready=await page.evaluate(expected=>{const detail={expectedSequence:expected,requestedAt:performance.now()};window.dispatchEvent(new CustomEvent('biolens:local-analysis-snapshot',{detail}));return detail.snapshot;},expected);return ready?.status==='ready'&&ready.sequenceMatchesExpected&&ready.revision===current.state.sequenceRevision.id;}).toBe(true);
      // Do not wait for a scene or parent presentation commit before exporting.
      const download=page.waitForEvent('download');await page.locator('.sidebar-bottom').getByRole('button',{name:'Export workspace',exact:true}).click();
      const bundle=JSON.parse(await fs.readFile(await(await download).path(),'utf8'));expect(await verifyProjectArchive(bundle)).toBe(true);
      const evidence=bundle.archive.sections.evidence,result=evidence.automaticSnapshot,lane=evidence.displayedSnapshot.tracks.find(track=>track.id==='automatic-motifs');
      expect(result.owner).toBe(work.id);expect(result.source).toMatchObject({domain:'project',genome:'custom',chrom:'automatic-archive',start:0,sequence:expected,revision:current.state.sequenceRevision.id});expect(result.motifs.total).toBe(total);
      expect(lane).toBeTruthy();expect(lane.features).toEqual(result.motifs.hits.map(hit=>({...hit,start:result.source.start+hit.start,end:result.source.start+hit.end,kind:'Motif prediction'})));
      // Canonical edits add reference mapping metadata; scientific measurements
      // remain unchanged, while the archive must retain that current mapping.
      expect(evidence.storedTracks).toEqual(current.state.tracks);const measured=current.state.tracks.find(track=>track.id==='preserved-zero');expect(evidence.displayedSnapshot.tracks.find(track=>track.id==='preserved-zero')).toEqual(measured);expect(measured.features).toHaveLength(1);expect(measured.features[0]).toMatchObject({id:'zero',start:20,end:24,value:0});if(base)expect(measured.features[0]).toMatchObject({referenceStart:20,referenceEnd:24});expect(bundle.archive.sections.sequences.working).toBe(expected);
      observations.push({revision:result.source.revision,total,ready,scope:'Export immediately after engine-ready probe; deferred parent commit gap not forced or claimed.'});
    }
    expect((await read()).events.filter(event=>event.type==='edit')).toHaveLength(2);expect(errors).toEqual([]);expect(scientific).toEqual([]);
  }finally{await testInfo.attach('automatic-archive-coherence',{contentType:'application/json',body:JSON.stringify({layout,observations,errors,scientific})});}
});
