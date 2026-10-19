import test from 'node:test';
import assert from 'node:assert/strict';
import {endpointBaseline,endpointDraft,readEndpointDraft,sameEndpointBaseline} from '../shared/annotation-endpoint-draft.js';
test('numeric endpoint envelope retains raw temporary input and isolates project sequence revision from reference identity',()=>{
 const a={start:20,end:30},state={genome:'hg38',chrom:'chr1',sequenceRevision:{id:'a'}};
 const baseline=endpointBaseline(a,state),draft=endpointDraft('', '3e',baseline);
 assert.equal(readEndpointDraft(draft).status,'known');assert.equal(readEndpointDraft(draft).record.first,'');
 assert.equal(sameEndpointBaseline(baseline,endpointBaseline(a,{...state,sequenceRevision:{id:'b'}})),false);
 const ref={...a,anchor:{domain:'reference',assembly:'hg38',contig:'chr2'}};
 assert.equal(sameEndpointBaseline(endpointBaseline(ref,state),endpointBaseline(ref,{...state,sequenceRevision:{id:'b'}})),true);
});
test('unknown numeric draft is retained as raw JSON rather than interpreted as coordinates',()=>{
 assert.equal(readEndpointDraft(null).status,'absent');
 const value={version:99,first:22,last:30};assert.deepEqual(JSON.parse(readEndpointDraft(value).raw),value);
 assert.equal(readEndpointDraft(endpointDraft('1','2',{domain:'project',assembly:'custom',contig:'x',start:-1,end:2,sequenceRevision:'a'})).status,'unknown');
});
