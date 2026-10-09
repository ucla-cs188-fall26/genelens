import test from 'node:test';import assert from 'node:assert/strict';
import {assembleTranscriptTemplate} from '../shared/transcript-primers.js';
import {projectTranscriptPrimer} from '../shared/transcript-primer-projection.js';
const state={sequence:'ACGTACGTACGT',reference:'ACGTACGTACGT',start:100,genome:'test',chrom:'chr1'};
const model={id:'tx',strand:'+',exons:[{start:100,end:104},{start:108,end:112}]};
const candidate={id:'pair',coordinateDomain:'transcript',forward:{start:2,end:6},reverse:{start:5,end:8},amplicon:{start:2,end:8}};
test('junction primer and amplicon remain independent exon segments in both domains',()=>{
  const template=assembleTranscriptTemplate(state,model),project=projectTranscriptPrimer(candidate,template),reference=projectTranscriptPrimer(candidate,template,{domain:'reference'});
  assert.deepEqual(project.parts.forward.segments.map(x=>[x.start,x.end]),[[2,4],[8,10]]);assert.deepEqual(reference.parts.amplicon.segments.map(x=>[x.start,x.end]),[[102,104],[108,112]]);assert.equal(project.parts.reverse.segments[0].strand,'-');assert.ok(reference.segments.every(x=>x.anchor.start===x.start));
});
test('negative transcript preserves transcript order while returning ascending genomic intervals',()=>{
  const template=assembleTranscriptTemplate(state,{...model,strand:'-'}),result=projectTranscriptPrimer(candidate,template,{domain:'reference'});assert.deepEqual(result.parts.forward.segments.map(x=>[x.start,x.end]),[[108,110],[102,104]]);assert.equal(result.parts.forward.segments[0].strand,'-');assert.equal(result.parts.reverse.segments[0].strand,'+');
});
test('working insertions are displayed but never fabricated in reference domain',()=>{
  const template=assembleTranscriptTemplate(state,model);template.templateBaseMap[3]={...template.templateBaseMap[3],source:null};const reference=projectTranscriptPrimer(candidate,template,{domain:'reference'}),project=projectTranscriptPrimer(candidate,template);assert.equal(reference.parts.forward.omittedBases,1);assert.equal(reference.parts.forward.complete,false);assert.equal(project.parts.forward.omittedBases,0);
});
test('reference flanks are omitted from working display with explicit partial coverage',()=>{
  const template=assembleTranscriptTemplate(state,model);template.templateBaseMap[2]={...template.templateBaseMap[2],working:null};const project=projectTranscriptPrimer(candidate,template);assert.equal(project.parts.amplicon.omittedBases,1);assert.equal(project.parts.amplicon.segments[0].start,3);
});
test('wrong revision and invalid offsets cannot create selectable overlays',()=>{
  const template=assembleTranscriptTemplate(state,model);assert.equal(projectTranscriptPrimer(candidate,template,{expectedSource:{...template.source,revision:'other'}}).status,'unresolved');assert.equal(projectTranscriptPrimer({...candidate,forward:{start:0,end:99}},template).status,'unresolved');
});
test('coding-only and unresolved imported geometry cannot claim a full transcript template',()=>{
  assert.equal(assembleTranscriptTemplate(state,{...model,exonCompleteness:'coding-segments-only'}).status,'unresolved');assert.equal(assembleTranscriptTemplate(state,{...model,status:'unresolved'}).status,'unresolved');
});
