import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createClassifierStageCapture} from '../server/classifier-stage-diagnostic.js';

const fixture=JSON.parse(await readFile(new URL('./fixtures/classifier-stage-captured-crlf.json',import.meta.url),'utf8'));
const bytes=Buffer.from(fixture.base64,'base64');
assert.equal(bytes.length,fixture.bytes);
assert.equal(createHash('sha256').update(bytes).digest('hex'),fixture.sha256);
const captured=chunks=>{const parser=createClassifierStageCapture();for(const chunk of chunks)parser.feed(chunk);parser.finish();return parser.status();};
const line=(stage='startup',elapsed=0)=>'BIOLENS_CLASSIFIER_STAGE '+JSON.stringify({stage,elapsedMs:elapsed});

test('actual retained Windows diagnostic bytes admit all thirteen exact stages',()=>{
  const result=captured([bytes]);assert.equal(result.invalid,false);assert.equal(result.complete,true);assert.equal(result.records.length,13);
  assert.deepEqual(result.last,{stage:'output-end',elapsedMs:20021.436});assert.equal(result.stderr,'');
});
test('CRLF framing is stable at every byte boundary and bytewise chunks',()=>{
  for(let split=0;split<=bytes.length;split++){
    const result=captured([bytes.subarray(0,split),bytes.subarray(split)]);
    assert.equal(result.complete,true,'split '+split);assert.equal(result.invalid,false);
  }
  assert.equal(captured([...bytes].map(value=>Buffer.from([value]))).complete,true);
});
test('existing LF positive and ordinary stderr CRLF meaning remain unchanged',()=>{
  const result=captured(['ordinary\r','\n',line()+'\n']);assert.equal(result.invalid,false);assert.equal(result.records.length,1);assert.equal(result.stderr,'ordinary\r\n');
});
test('embedded or extra carriage returns are not content normalization',()=>{
  for(const raw of [line()+'\r\r\n',line().replace(':', '\r:')+'\n',line().replace('startup','start\rup')+'\r\n',line()+'\r'])assert.equal(captured([raw]).invalid,true);
});
test('forged order, duplicates, arbitrary trailing whitespace and overflow stay rejected',()=>{
  for(const raw of [line('stdin-begin')+'\r\n',line()+'\r\n'+line()+'\r\n',line()+' \r\n','BIOLENS_CLASSIFIER_STAGE '+('x'.repeat(300))+'\r\n'])assert.equal(captured([raw]).invalid,true);
});
