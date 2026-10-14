import test from 'node:test';
import assert from 'node:assert/strict';
import {automaticPresentationKey,automaticPresentationValue,updateAutomaticPresentation} from '../shared/automatic-result-presentation.js';

test('presentation preferences retain functional updates without mutating caller state',()=>{
  let original={};for(const [key,value]of [['limit:motifs',40],['detail:motifs',true],['jaspar:query','TP53'],['jaspar:page',2]])original=updateAutomaticPresentation(original,key,value,20);
  const next=updateAutomaticPresentation(original,'limit:motifs',value=>value+20,20);
  assert.equal(automaticPresentationValue(next,'limit:motifs',20),60);
  assert.equal(automaticPresentationValue(original,'limit:motifs',20),40);
  assert.equal(automaticPresentationValue(next,'detail:motifs',false),true);
  assert.equal(automaticPresentationValue(next,'jaspar:query',''),'TP53');
  assert.equal(automaticPresentationValue(next,'jaspar:page',0),2);
  assert.equal(automaticPresentationValue(next,'missing',7),7);
});

test('presentation values reject malformed types and stay bounded',()=>{
  for(const [key,value] of [['limit:a',true],['limit:a',19],['limit:a',2001],['detail:a','true'],['jaspar:query','x'.repeat(513)],['jaspar:page',-1],['jaspar:page',1.5],['unsupported',20]]){
    assert.throws(()=>updateAutomaticPresentation({},key,value,20));
  }
  let record={};
  for(let index=0;index<200;index++)record=updateAutomaticPresentation(record,`limit:group-${index}`,20,20);
  assert.equal(Object.keys(record).length,128);
  assert.equal(automaticPresentationValue(record,'limit:group-199',0),20);
  assert.equal(automaticPresentationValue({'limit:a':true},'limit:a',20),20);
});
test('domain-separated raw keys cannot alias their literal encoded representation',()=>{
 const long='detail:variant:'+JSON.stringify(['phased','source'.repeat(100),'sample','PS']),encoded=automaticPresentationKey(long);assert.ok(encoded.length<=220);assert.notEqual(automaticPresentationKey(encoded),encoded);
 let record=updateAutomaticPresentation({},long,true,false);record=updateAutomaticPresentation(record,encoded,false,true);assert.equal(automaticPresentationValue(record,long,false),true);assert.equal(automaticPresentationValue(record,encoded,true),false);
 record=updateAutomaticPresentation(record,long,value=>!value,false);assert.equal(automaticPresentationValue(record,long,true),false);
});
