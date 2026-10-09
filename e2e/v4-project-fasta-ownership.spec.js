import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {liveResourceFixture,navigateWindow,settleTiles} from './helpers/live-resource-fixture.js';

for(const layout of ['Studio','Immersive'])test(`${layout}: File FASTA BED and VCF preserve saved and historical ownership while browsing away`,async({page},testInfo)=>{
 const fixture={requests:[],errors:[],unexpected:[]},exports=[];let complete=false;
 const downloadText=async name=>{
  await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();
  const pending=page.waitForEvent('download');await page.getByRole('button',{name,exact:true}).click();return fs.readFile(await(await pending).path(),'utf8');
 };
 const exportDNA=async expected=>{
  const saved=await downloadText('Export DNA FASTA'),sequence=saved.split(/\r?\n/).filter(line=>line&&!line.startsWith('>')).join('');exports.push({header:saved.split(/\r?\n/)[0],length:sequence.length,matches:sequence===expected});expect(sequence).toBe(expected);
  const rows=text=>text.split(/\r?\n/).filter(line=>line&&!line.startsWith('#')).map(line=>line.split('\t'));
  const bed=rows(await downloadText('Export interval annotations (mapped BED)'));expect(bed).toEqual([['chrFixture','8196','8200','Saved project interval','0','+'],['chrIndependent','200000','200008','Independent reference interval','0','-']]);
  const vcf=rows(await downloadText('Export compatible difference (VCF)'));expect(vcf).toEqual(expected===fixture.work.initial.sequence?[]:[['chrFixture','8193','.','A','T','.','.','.']]);exports.push({bedRows:bed.length,vcfRows:vcf.length});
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
