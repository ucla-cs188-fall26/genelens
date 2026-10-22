import test from 'node:test';
import assert from 'node:assert/strict';
import {fulfillEvidenceFixture} from '../e2e/helpers/evidence-progress-fixture.js';
import {readEvidenceProgress} from '../shared/evidence-progress-wire.js';
function route(url){return {request:()=>({url:()=>url}),fulfill(value){this.value=value;return Promise.resolve();}};}
test('browser progressive fixture preserves exact catalog/provider/hub/sample authority and biological row fields',async()=>{
 const url='http://fixture/api/track?genome=mm39&chrom=chr7&start=0&end=16&id=catalog&hubUrl=https%3A%2F%2Fexample.org%2Fhub.txt&delivery=progressive',r=route(url),row={id:'original',name:'Observed',start:2,end:8,value:0,strand:'-',details:{original:'record'}},data={sourceTrack:'provider',sample:'heart',snapshotId:'snapshot',sourceVersion:'v1',features:[row]};
 await fulfillEvidenceFixture(r,data);assert.equal(r.value.json,undefined);assert.match(r.value.headers['content-type'],/ndjson/);
 const result=await readEvidenceProgress(new Response(r.value.body,{headers:r.value.headers}),{expected:{source:{assembly:'mm39',source:'UCSC',hubUrl:'https://example.org/hub.txt',catalogId:'catalog',sourceTrack:'provider',sample:'heart',snapshotId:'snapshot'},chrom:'chr7',start:0,end:16,requestedSourceVersion:null}});
 assert.equal(result.status,'complete');for(const [key,value]of Object.entries(row))assert.deepEqual(result.snapshot.features[0][key],value);assert.equal(result.snapshot.features[0].provenance.track,'catalog');assert.equal(result.snapshot.features[0].anchor.sample,'heart');assert.deepEqual(data.features,[row]);
});
test('browser fixture keeps legacy track/document JSON exact rather than adding production fallback',async()=>{
 for(const url of ['http://fixture/api/track?genome=hg38','http://fixture/api/workspaces/one']){const r=route(url),data={features:[],status:'empty'};await fulfillEvidenceFixture(r,data);assert.deepEqual(r.value,{json:data});}
});
