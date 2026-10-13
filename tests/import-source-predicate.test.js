import test from 'node:test';
import assert from 'node:assert/strict';
import {isUserImportSource,isImportedTrack,sourceScopedImportedTracks} from '../shared/import-source-context.js';

const original=source=>/^User (?:VCF )?import$/.test(source||'');
const originalTrack=track=>!!track?.importDataset||original(track?.source)||(Array.isArray(track?.features)?track.features:track?.features&&typeof track.features==='object'?[track.features]:[]).some(feature=>original(feature?.provenance?.source));

test('primitive source predicate matches original language and adversarial one-character variations',()=>{
 const alphabet=Array.from({length:128},(_,index)=>String.fromCharCode(index)).concat(['\u00a0','\u2028','\u2029','\ud800','\udfff','🧬']);
 const strings=new Set(['','UCSC','User imported','User VCF imports','user import','User  import','User VCF  import']);
 for(const label of ['User import','User VCF import']){
  strings.add(label);
  for(let index=0;index<=label.length;index++)for(const character of alphabet){strings.add(label.slice(0,index)+character+label.slice(index));if(index<label.length)strings.add(label.slice(0,index)+character+label.slice(index+1));}
  for(let index=0;index<label.length;index++)strings.add(label.slice(0,index)+label.slice(index+1));
 }
 for(const source of strings)assert.equal(isUserImportSource(source),original(source),JSON.stringify(source));
 assert.deepEqual([...strings].filter(isUserImportSource).sort(),['User VCF import','User import']);
});

test('legacy primitive and object coercion, hints, and thrown errors remain identical',()=>{
 for(const source of [undefined,null,false,true,0,-0,NaN,Infinity,1,0n,1n,new String('User import'),new String('User VCF import'),[],['User import'],['User','import'],{toString:()=> 'User import'},{[Symbol.toPrimitive]:hint=>{assert.equal(hint,'string');return 'User VCF import';}},{toString:()=>5,valueOf:()=> 'User import'}])assert.equal(isUserImportSource(source),original(source));
 for(const makeSource of [()=>Symbol('User import'),()=>({toString(){throw Error('Cannot coerce');}}),()=>({[Symbol.toPrimitive]:()=>Symbol('source')}),()=>({toString:()=>({}),valueOf:()=>({})})]){
  let before,after;try{original(makeSource());}catch(error){before=error;}try{isUserImportSource(makeSource());}catch(error){after=error;}
  assert.equal(after?.constructor,before?.constructor);assert.equal(after?.message,before?.message);
 }
});

test('mixed tracks retain full provenance scan, short-circuit order, mutable-record detection and scope validation',()=>{
 const feature={id:'record',start:1,end:2,anchor:{assembly:'hg38',contig:'chr1',start0:1,end0:2},provenance:{source:'UCSC'}};
 const track={id:'measured',source:'UCSC',features:[null,{provenance:{source:'UCSC'}},feature]};
 assert.equal(isImportedTrack(track),false);feature.provenance.source='User import';assert.equal(isImportedTrack(track),true,'No identity-only cache hides mutated provenance');
 for(const value of [null,{},track,{features:feature},{source:'User VCF import'},{importDataset:{}},{features:[{provenance:{source:new String('User import')}}]}])assert.equal(isImportedTrack(value),originalTrack(value));
 const order=[],observed={get importDataset(){order.push('dataset');return null;},get source(){order.push('source');return 'UCSC';},features:[{get provenance(){order.push('first');return {source:'UCSC'};}},{get provenance(){order.push('second');return {source:'User import'};}},{get provenance(){throw Error('Short-circuit past matching record');}}]};
 assert.equal(isImportedTrack(observed),true);assert.deepEqual(order,['dataset','source','first','second']);
 const imported={id:'mixed',source:'UCSC',features:[feature]},matching=sourceScopedImportedTracks([imported],{genome:'hg38',chrom:'chr1'});
 assert.equal(matching[0].features.length,1);assert.equal(sourceScopedImportedTracks([imported],{genome:'mm39',chrom:'chr1'})[0].features.length,0);
 feature.anchor.contig='chr2';assert.equal(sourceScopedImportedTracks([imported],{genome:'hg38',chrom:'chr1'})[0].features.length,0,'Identity checks still reject mismatched source coordinates');
});
