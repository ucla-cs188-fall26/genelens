import test from 'node:test';
import assert from 'node:assert/strict';
import {cancelledEvidence,initialRetrievalTracks,evidenceRetrievalIdentity} from '../shared/evidence-retrieval-state.js';
import {emptyEvidenceMessage} from '../shared/evidence-display-status.js';

test('targeted retry preserves observed rows and unaffected track identity before any timer',()=>{
 const a={id:'a',status:'partial',features:[{id:'one',start:1,end:3}],completeness:{complete:false}},b={id:'b',status:'complete',features:[{id:'two'}]};
 const next=initialRetrievalTracks([{id:'a'},{id:'b'}],{key:'same',tracks:[a,b]},{key:'same',retry:true,source:'a'});
 assert.equal(next[0].features,a.features);assert.equal(next[0].completeness,a.completeness);assert.equal(next[0].status,'retrying');assert.equal(next[1],b);
 assert.deepEqual(initialRetrievalTracks([{id:'a'}],{key:'old-owner-source-viewport',tracks:[a]},{key:'new-owner-source-viewport'})[0].features,[]);
});
test('cancel retains completeness and rows; missing cancelled coverage is never completed absence',()=>{
 const track={id:'a',features:[],completeness:{complete:false},viewportCoverage:{partial:true}};
 const cancelled=cancelledEvidence(track);assert.equal(cancelled.features,track.features);assert.equal(cancelled.completeness,track.completeness);assert.equal(cancelled.status,'cancelled');assert.doesNotMatch(emptyEvidenceMessage(cancelled),/No records in covered interval/);
});
test('retrieval stop identity ignores presentation but not owner, source or assembly',()=>{
 const track={id:'a',source:'UCSC',sourceVersion:'v1'},key=evidenceRetrievalIdentity(track,'hg38','one');
 assert.equal(evidenceRetrievalIdentity({...track,scaleLock:[-2,2],label:'renamed'},'hg38','one'),key);
 for(const identity of [evidenceRetrievalIdentity(track,'hg19','one'),evidenceRetrievalIdentity(track,'hg38','two'),evidenceRetrievalIdentity({...track,sourceVersion:'v2'},'hg38','one'),evidenceRetrievalIdentity({...track,kind:'genes'},'hg38','one'),evidenceRetrievalIdentity({...track,assembly:'hg19'},'hg38','one')])assert.notEqual(identity,key);
});
