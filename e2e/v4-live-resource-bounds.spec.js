import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {liveResourceFixture,resourceSnapshot,navigateWindow,settleTiles,sourceKey,visibleEvidence,SOURCE_VERSION} from './helpers/live-resource-fixture.js';

for(const layout of ['Studio','Immersive'])test(`${layout}: mounted evidence LRU and service subscriptions remain bounded across moving viewports`,async({page},testInfo)=>{
 test.setTimeout(240000);
 const fixture={requests:[],errors:[],unexpected:[]},samples=[],phases=[],pressureExceptions=[];
 let complete=false,capacity=null,phase='setup',requests=fixture.requests;
 const counters=s=>({jobs:s.jobs.subscribers,fields:s.fields.listeners,statuses:s.fields.statusListeners,statusGroups:s.fields.statusListenerGroups});
 const sample=async label=>{const s=await resourceSnapshot(page);expect(s.status).toBe('ready');expect(s.owner).toBe(fixture.work.id);expect(s.source.genome).toBe('hg38');expect(s.source.chrom).toBe('chrFixture');expect(s.live).toBe(true);expect(s.evidence.entries).toBeLessThanOrEqual(s.evidence.maxEntries);expect(s.evidence.accountedBytes).toBeLessThanOrEqual(s.evidence.maxBytes);
  expect(s.jobs.protectedWorkspaces).toBeLessThanOrEqual(s.jobs.workspaces);expect(s.jobs.monitors).toBeLessThanOrEqual(s.jobs.protectedWorkspaces);
  if(!s.jobs.pressure)expect(s.jobs.workspaces).toBeLessThanOrEqual(s.jobs.retainedWorkspaces);
  else{expect(s.jobs.workspaces).toBeGreaterThan(s.jobs.retainedWorkspaces);expect(s.jobs.protectedWorkspaces).toBeGreaterThan(0);pressureExceptions.push({label,service:'jobs',...s.jobs});}
  if(!s.fields.pressure){expect(s.fields.entries).toBeLessThanOrEqual(s.fields.maxEntries);expect(s.fields.bytes).toBeLessThanOrEqual(s.fields.maxBytes);}
  else{expect(s.fields.entries>s.fields.maxEntries||s.fields.bytes>s.fields.maxBytes).toBe(true);pressureExceptions.push({label,service:'fields',...s.fields,limitation:'Counter API does not enumerate protected draft values; preserved manual draft is checked through actual UI, not discarded to meet a target.'});}
  samples.push({label,...s});return s;};
 try{
  await liveResourceFixture(page,layout,fixture);requests=fixture.requests;phase='cache-traversal';
  const first=await settleTiles(page,fixture);capacity=first.snapshot.evidence.maxEntries;
  expect(capacity).toBeGreaterThan(0);expect(first.snapshot.evidence.maxBytes).toBeGreaterThan(0);
  const initialKeys=first.tiles.map(sourceKey),visited=[{index:0,keys:initialKeys}];
  const windows=Math.ceil(capacity/first.tiles.length)+2;
  for(let index=1;index<=windows;index++){
   const before=requests.length;await navigateWindow(page,index);const {tiles}=await settleTiles(page,fixture);
   const actual=requests.slice(before);expect(actual.map(item=>item.key).sort()).toEqual(tiles.map(sourceKey).sort());expect(actual.every(item=>item.fulfilled&&!item.failed)).toBe(true);
   visited.push({index,keys:tiles.map(sourceKey)});await sample(`window-${index}`);
  }
  expect(new Set(requests.map(item=>item.key)).size).toBeGreaterThan(capacity);
  expect((await resourceSnapshot(page)).evidence.entries).toBe(capacity);
  // Nearby newest windows remain cached, including every offscreen margin tile.
  for(const index of [windows-1,windows]){
   const before=requests.length;await navigateWindow(page,index);await settleTiles(page,fixture);
   await page.waitForTimeout(250);expect(requests.slice(before)).toEqual([]);await sample(`recent-reuse-${index}`);
  }
  const beforeOld=requests.length;await navigateWindow(page,0);await settleTiles(page,fixture);
  expect(requests.slice(beforeOld).map(item=>item.key).sort()).toEqual(initialKeys.sort());await sample('oldest-refetched');
  // A failed new viewport remains failed until explicit source retry; all margins
  // must recover, not merely the visible center, without changing construct DNA.
  phase='source-recovery';fixture.fail=true;await navigateWindow(page,windows+2);await settleTiles(page,fixture,{failed:true});await sample('source-failed');
  fixture.fail=false;const details=await visibleEvidence(page);await details.getByRole('button',{name:'Retry this source',exact:true}).click();await settleTiles(page,fixture);await sample('source-retried');
  // Warm a real shared tool draft first. Entries are retained intentionally;
  // compare individual listeners at matching closed phases, not entry count zero.
  phase='subscriptions';await page.getByRole('button',{name:'AlphaFold',exact:true}).click();await page.locator('#af-accession').fill('P12345');await page.getByRole('button',{name:'Close tool panel',exact:true}).click();
  await expect.poll(async()=>(await resourceSnapshot(page)).jobs.monitors).toBe(0);
  const baseline=await sample('closed-baseline');
  for(let cycle=0;cycle<6;cycle++){
   await page.getByRole('button',{name:'AlphaFold',exact:true}).click();await expect(page.locator('#af-accession')).toHaveValue('P12345');
   await expect.poll(async()=>(await resourceSnapshot(page)).jobs.subscribers).toBeGreaterThan(baseline.jobs.subscribers);
   phases.push({cycle,phase:'open',...await resourceSnapshot(page)});
   await page.getByRole('button',{name:'Close tool panel',exact:true}).click();
   await expect.poll(async()=>counters(await resourceSnapshot(page))).toEqual(counters(baseline));
   await expect.poll(async()=>(await resourceSnapshot(page)).jobs.monitors).toBe(0);
   phases.push({cycle,phase:'closed',...await sample(`closed-${cycle}`)});
  }
  phase='draft-reload';await page.reload();await settleTiles(page,fixture);await page.getByRole('button',{name:'AlphaFold',exact:true}).click();await expect(page.locator('#af-accession')).toHaveValue('P12345');await page.getByRole('button',{name:'Close tool panel',exact:true}).click();
  expect(fixture.work.state.sequence).toBe(fixture.original.sequence);expect(fixture.work.state.reference).toBe(fixture.original.reference);expect(fixture.work.state.sequenceRevision).toEqual(fixture.original.sequenceRevision);expect(fixture.work.state.trackIntents[0].sourceVersion).toBe(SOURCE_VERSION);
  phase='client-construct-export';await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();const download=page.waitForEvent('download');await page.getByRole('button',{name:'Export DNA FASTA',exact:true}).click();const fasta=await fs.readFile(await(await download).path(),'utf8');expect(fasta.split(/\r?\n/).filter(line=>line&&!line.startsWith('>')).join('')).toBe(fixture.original.sequence);
  expect(fixture.work.events.every(event=>['view','browse','selection'].includes(event.type))).toBe(true);
  expect(requests.every(item=>item.query.id==='fixture-signal'&&item.query.genome==='hg38'&&item.query.chrom==='chrFixture')).toBe(true);
  expect(fixture.unexpected).toEqual([]);expect(fixture.errors).toEqual([]);complete=true;
 }finally{
  await testInfo.attach('live-resource-observations',{body:JSON.stringify({layout,complete,phase,capacity,samples,phases,pressureExceptions,requests:fixture.requests,errors:fixture.errors,unexpected:fixture.unexpected,scope:'Actual mounted caches/services with synthetic HTTP evidence and local draft persistence, not real-server durability; entry pressure, not byte-pressure or all-day leak certification. Instrumented resource observation, not performance acceptance.'}),contentType:'application/json'});
 }
});
