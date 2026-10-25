import test from 'node:test';
import assert from 'node:assert/strict';
import {originalMetadataChunk} from '../shared/original-metadata-chunk.js';
test('bounded random-access metadata chunks retain every original code unit without splitting supplied pairs',()=>{
 for(const text of ['', 'plain', 'A'.repeat(10000), '\uD83D\uDE00'.repeat(4000),'A'.repeat(2046)+'\uD83D\uDE00'+'B'.repeat(2046)+'\uD83D\uDE00'+'TAIL','\uD800unpaired\uDC00']){
  const count=originalMetadataChunk(text).pages,chunks=[];
  for(let page=0;page<count;page++){const chunk=originalMetadataChunk(text,page);assert.ok(chunk.value.length<=2048);assert.equal(chunk.value,text.slice(chunk.start,chunk.end));if(page)assert.equal(chunk.start,originalMetadataChunk(text,page-1).end);chunks.push(chunk.value);}
  assert.equal(chunks.join(''),text);assert.equal(originalMetadataChunk(text,Number.MAX_SAFE_INTEGER).page,count-1);
  if(text.includes('\uD83D\uDE00'))for(const chunk of chunks){assert.equal(/[\uD800-\uDBFF]$/.test(chunk),false);assert.equal(/^[\uDC00-\uDFFF]/.test(chunk),false);}
 }
 for(const page of [-1,1.5,NaN,Infinity])assert.throws(()=>originalMetadataChunk('original',page),TypeError);
});
