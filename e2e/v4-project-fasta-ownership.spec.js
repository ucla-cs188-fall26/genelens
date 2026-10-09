import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {liveResourceFixture,navigateWindow,settleTiles} from './helpers/live-resource-fixture.js';

for(const layout of ['Studio','Immersive'])test(`${layout}: File FASTA exports the saved construct while browsing away and exact historical DNA on replay`,async({page},testInfo)=>{
 const fixture={requests:[],errors:[],unexpected:[]},exports=[];let complete=false;
 const exportDNA=async expected=>{
  await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();
  const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Export DNA FASTA',exact:true}).click();
  const saved=await fs.readFile(await(await pending).path(),'utf8');const sequence=saved.split(/\r?\n/).filter(line=>line&&!line.startsWith('>')).join('');exports.push({header:saved.split(/\r?\n/)[0],length:sequence.length,matches:sequence===expected});expect(sequence).toBe(expected);
 };
 try{
  await liveResourceFixture(page,layout,fixture,{historyEdit:true});await settleTiles(page,fixture);
  const initialDNA=fixture.work.initial.sequence,editedDNA=fixture.original.sequence;expect(initialDNA).not.toBe(editedDNA);
  await navigateWindow(page,10);await settleTiles(page,fixture);await exportDNA(editedDNA);
  // The browse event has no authority to replace the saved construct. Replay
  // traverses both the pre-edit snapshot and the later off-construct location.
  const browseRevision=fixture.work.events.findLast(event=>event.type==='browse').revision;
  await page.locator('.studio-menu > summary').filter({hasText:/^Edit$/}).click();await page.getByRole('button',{name:'History & replay',exact:true}).click();
  const slider=page.getByRole('slider',{name:'History revision',exact:true});
  for(const revision of [browseRevision,0,1,browseRevision]){
   await slider.fill(String(revision));await expect(page.getByRole('region',{name:'Historical playback'})).toContainText(`Revision ${revision}`);
   const before=fixture.work.events.length;await exportDNA(revision===0?initialDNA:editedDNA);expect(fixture.work.events).toHaveLength(before);
  }
  await page.getByRole('button',{name:'Return to live',exact:true}).click();await exportDNA(editedDNA);
  expect(fixture.work.state.sequence).toBe(editedDNA);expect(fixture.work.events.filter(event=>event.type==='edit')).toHaveLength(1);expect(fixture.unexpected).toEqual([]);expect(fixture.errors).toEqual([]);complete=true;
 }finally{await testInfo.attach('project-fasta-ownership-observations',{body:JSON.stringify({layout,complete,exports,errors:fixture.errors,unexpected:fixture.unexpected,scope:'Stored synthetic edit and real client browse/replay/export UI; no claim of server durability or export of unsaved drafts.'}),contentType:'application/json'});}
});
