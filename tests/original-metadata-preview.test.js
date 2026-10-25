import test from 'node:test';
import assert from 'node:assert/strict';
import {originalMetadataPreview,ORIGINAL_METADATA_PREVIEW_LIMIT} from '../shared/original-metadata-preview.js';

test('known primitive previews preserve type-specific values without bigint/object coercion',()=>{
 for(const [value,text]of [[0,'0'],[-0,'-0'],[false,'false'],[true,'true'],[null,'null'],[undefined,'undefined'],[NaN,'NaN'],[Infinity,'Infinity'],[-Infinity,'-Infinity'],[Number.MAX_VALUE,String(Number.MAX_VALUE)]])assert.equal(originalMetadataPreview(value).text,text);
 let reads=0;const object={get toString(){reads++;throw Error('No object method lookup');},get toJSON(){reads++;throw Error('No serializer lookup');}};
 for(const value of [object,[],123n,Symbol('unchanged'),()=>{}])assert.equal(originalMetadataPreview(value),null);
 assert.equal(reads,0);assert.deepEqual(originalMetadataPreview(''),{text:'""',empty:true,truncated:false});
});

test('80-unit string boundary never splits supplied surrogate pair and never copies full long source',()=>{
 assert.equal(ORIGINAL_METADATA_PREVIEW_LIMIT,80);
 for(let padding=77;padding<=81;padding++){
  const source='A'.repeat(padding)+'\uD83D\uDE00'+'TAIL',preview=originalMetadataPreview(source);
  assert.ok(preview.text.length<=80);assert.equal(/[\uD800-\uDBFF]$/.test(preview.text),false);assert.equal(preview.truncated,true);assert.ok(source.startsWith(preview.text));
 }
 const exact='A'.repeat(78)+'\uD83D\uDE00';assert.equal(exact.length,80);assert.deepEqual(originalMetadataPreview(exact),{text:exact,empty:false,truncated:false});
 const huge='A'.repeat(100000)+'ORIGINALTAIL',preview=originalMetadataPreview(huge);assert.equal(preview.text,'A'.repeat(80));assert.equal(preview.truncated,true);assert.equal(huge.slice(-12),'ORIGINALTAIL');
});
