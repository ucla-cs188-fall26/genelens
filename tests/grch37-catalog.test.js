import test from 'node:test';
import assert from 'node:assert/strict';
import {organisms,genomeId} from '../server/genome.js';

test('GRCh37 is explicitly selectable without relabeling the GRCh38 default',()=>{
 assert.equal(organisms[0].id,'hg38');
 const reference=organisms.find(item=>item.id==='hg19');
 assert.equal(reference.assembly,'GRCh37');assert.equal(reference.scientific,'Homo sapiens');
 assert.doesNotThrow(()=>genomeId('hg19'));
 assert.doesNotThrow(()=>genomeId('hg38'));
 assert.throws(()=>genomeId('GRCh37-unverified'),/Unsupported/);
});
