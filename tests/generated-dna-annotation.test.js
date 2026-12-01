import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {annotateGeneratedDna,annotationLayout,KNOWN_SITES,FEATURE_KINDS} from '../shared/generated-dna-annotation.js';

const kinds=annotation=>annotation.features.map(feature=>feature.kind);

test('an exact recognition site is placed on the bases it was found at',()=>{
 const annotation=annotateGeneratedDna('ACGTGAATTCACGT','DNA containing the EcoRI recognition site GAATTC');
 const site=annotation.features.find(feature=>feature.kind==='restriction-site');
 assert.equal(site.start,4);
 assert.equal(site.end,10);
 assert.equal(site.label,'EcoRI site');
 assert.match(site.detail,/bases 5–10/);
 assert.match(site.detail,/not proof the enzyme cuts/);
});

test('what was asked for is checked against what was returned, both ways',()=>{
 const found=annotateGeneratedDna('ACGTGAATTCACGT','an EcoRI site please');
 assert.deepEqual(found.requested.map(item=>[item.label,item.satisfied]),[['EcoRI site (GAATTC)',true]]);
 assert.match(found.requested[0].note,/first at base 5/);

 const missing=annotateGeneratedDna('ACGTACGTACGT','an EcoRI site please');
 assert.equal(missing.requested[0].satisfied,false);
 assert.equal(missing.requested[0].note,'Not found anywhere in the returned sequence.');
 assert.ok(!missing.features.some(feature=>feature.kind==='restriction-site'));
});

test('a reading frame is translated, and a requested peptide is confirmed from it',()=>{
 const annotation=annotateGeneratedDna('ATGGCTCTGGCTTAA','Encode the peptide MALA');
 const frame=annotation.features.find(feature=>feature.kind==='reading-frame'&&feature.strand==='+');
 assert.equal(frame.protein,'MALA*');
 assert.equal(frame.label,'Reads as MALA');
 assert.match(frame.detail,/standard genetic code/);
 assert.deepEqual(annotation.requested.map(item=>item.satisfied),[true]);
 assert.match(annotation.requested[0].note,/translates to exactly this/);
});

test('a peptide that was asked for but not encoded is reported as not found',()=>{
 const annotation=annotateGeneratedDna('ATGGGTGGTGGTTAA','Encode the peptide MALA');
 assert.equal(annotation.requested[0].satisfied,false);
 assert.equal(annotation.requested[0].note,'No complete reading frame translates to exactly this peptide.');
});

test('every repeat of a site is marked, not just the first',()=>{
 const annotation=annotateGeneratedDna('GAATTCTTGAATTC','EcoRI');
 const sites=annotation.features.filter(feature=>feature.kind==='restriction-site');
 assert.deepEqual(sites.map(site=>site.start),[0,8]);
 assert.equal(annotation.requested[0].at.length,2);
 assert.match(annotation.requested[0].note,/Found 2 times/);
});

test('characters that are not DNA bases are shown as such, and translation stops',()=>{
 const annotation=annotateGeneratedDna('ATGGCTXXCTGGCT','');
 assert.equal(annotation.status,'partly-unreadable');
 const unreadable=annotation.features.filter(feature=>feature.kind==='unreadable');
 assert.equal(unreadable.length,1,'adjacent unreadable characters become one span');
 assert.deepEqual([unreadable[0].start,unreadable[0].end],[6,8]);
 assert.ok(!kinds(annotation).includes('reading-frame'));
 assert.match(annotation.note,/not DNA bases/);
});

test('an empty result says so instead of drawing an empty picture',()=>{
 const annotation=annotateGeneratedDna('','an EcoRI site');
 assert.equal(annotation.status,'absent');
 assert.deepEqual(annotation.features,[]);
 assert.equal(annotation.requested[0].satisfied,false);
 assert.match(annotation.requested[0].note,/No sequence was returned/);
});

test('GC is counted over readable bases only, and is absent when there are none',()=>{
 assert.equal(annotateGeneratedDna('GGCC','').gc,1);
 assert.equal(annotateGeneratedDna('ATAT','').gc,0);
 assert.equal(annotateGeneratedDna('GGCCXX','').gc,1);
 assert.equal(annotateGeneratedDna('XX','').gc,null);
});

test('features are ordered along the sequence so the picture reads left to right',()=>{
 const annotation=annotateGeneratedDna('ATGGCTCTGGCTTAAGGATCCGAATTC','');
 const starts=annotation.features.map(feature=>feature.start);
 assert.deepEqual(starts,[...starts].sort((first,second)=>first-second));
});

test('layout keeps every feature inside the drawn width, on its own lane',()=>{
 const annotation=annotateGeneratedDna('ATGGCTCTGGCTTAAGAATTC','');
 const layout=annotationLayout(annotation,{width:20});
 assert.equal(layout.spans.length,annotation.features.length);
 for(const span of layout.spans){
  assert.ok(span.x-span.extent/2>=-10.001&&span.x+span.extent/2<=10.001,'a span may not run off the ribbon');
  assert.equal(span.lane,FEATURE_KINDS[span.feature.kind].lane);
  assert.ok(span.extent>0);
 }
 assert.equal(new Set(layout.spans.map(span=>span.y)).size<=Object.keys(FEATURE_KINDS).length,true);
});

test('the three known sites are the ones the restriction collection declares',()=>{
 assert.deepEqual(KNOWN_SITES.map(site=>site.name),['EcoRI','BamHI','HindIII']);
 assert.deepEqual(KNOWN_SITES.map(site=>site.pattern),['GAATTC','GGATCC','AAGCTT']);
});

test('the scene renders on demand and keeps the exact sequence text available',async()=>{
 const scene=await readFile(new URL('../src/GeneratedDnaScene.jsx',import.meta.url),'utf8');
 assert.ok(scene.includes('frameloop="demand"'),'a second canvas must not run a continuous loop');
 const panel=await readFile(new URL('../src/TrainingPanel.jsx',import.meta.url),'utf8');
 assert.ok(panel.includes('<GeneratedDnaScene'));
 assert.ok(panel.includes('className="sequence-result"'),'the plain sequence text stays available to copy');
 assert.ok(panel.includes('Open candidate in genome workspace'),'the existing output actions are unchanged');
});
