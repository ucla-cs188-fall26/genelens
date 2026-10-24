import test from 'node:test';
import assert from 'node:assert/strict';
import {createTranscriptReadScope} from '../shared/transcript-read-scope.js';
import {createEvidenceDependencySource,EVIDENCE_DEPENDENCY_SOURCE as brand} from '../shared/evidence-selected-source.js';
const model=id=>({id,genome:'hg38',chrom:'chr1',strand:'+',exons:[{start:0,end:30}],cdsStart:0,cdsEnd:30,geneticCode:1});
function source(id,models){let live=true;const intent={id,assembly:'hg38',source:'UCSC',catalogId:id,sourceTrack:id,kind:'genes'};
 const track={...intent,sourceVersion:'observed-v1',[brand]:createEvidenceDependencySource({intent,assembly:'hg38',workspaceId:'workspace',actorId:'actor',sessionToken:{},ledger:{owns:()=>true},isCurrent:()=>true,readScope:{workspaceId:'workspace',isCurrent:()=>true},sourceOwner:{isCurrent:()=>live}})};
 return {track,models,retire(){live=false;}};
}
test('all required qualified model sources retain read ownership through unrelated metadata only',()=>{
 const a=source('a',[model('a')]),b=source('b',[model('b')]);let full=true;const fallback={isCurrent:()=>full};
 const read=createTranscriptReadScope({models:[...a.models,...b.models],sources:[a,b],workspaceId:'workspace',fallback});
 assert.equal(read.qualified,true);assert.equal(read.isCurrent(),true);full=false;assert.equal(read.isCurrent(),true);
 b.retire();assert.equal(read.isCurrent(),false,'ordinary all-model ownership includes B even if A selected');
});
test('observed version, immutable genetic/model and source retirement cannot reuse captured read scope',()=>{
 for(const mutate of [s=>{s.track.sourceVersion='v2';},s=>{s.models[0].geneticCode=2;},s=>{s.models[0].exons[0].end=31;},s=>s.retire()]){
  const a=source('a',[model('a')]),read=createTranscriptReadScope({models:a.models,sources:[a],workspaceId:'workspace',fallback:{isCurrent:()=>true}});
  mutate(a);assert.equal(read.isCurrent(),false);
 }
});
test('imported, missing and cross-source ambiguous models retain full scientific fallback',()=>{
 for(const sources of [[],[{track:{id:'import'},models:[model('a')]}],[source('a',[model('a')]),source('b',[model('a')])]]){
  let full=true;const fallback={isCurrent:()=>full},read=createTranscriptReadScope({models:[model('a')],sources,workspaceId:'workspace',fallback});
  assert.equal(read.qualified,false);assert.equal(read.isCurrent(),true);full=false;assert.equal(read.isCurrent(),false);
 }
});
