import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compatibility} from '../server/population.js';
import {reverseComplement} from '../shared/model.js';
test('individual variants destroying a PAM or binding site prevent guide compatibility',()=>{
 const sequence='ACGTACGTACGTACGTACGT',guide={id:'g',sequence,position:100,chrom:'chr1',efficiency:.9,strand:'+'};
 const person={id:'p',start:100,chrom:'chr1',sequence:sequence+'AGG'};
 assert.equal(compatibility(guide,person,.8),true);
 assert.equal(compatibility(guide,{...person,sequence:sequence+'AGA'},.8),false);
 assert.equal(compatibility(guide,{...person,sequence:'T'+sequence.slice(1)+'AGG'},.8),false);
 assert.equal(compatibility(guide,{...person,chrom:'chr2'},.8),false);
 assert.equal(compatibility(guide,person,.95),false);
 assert.equal(compatibility({...guide,strand:'-'},{...person,sequence:reverseComplement(sequence+'AGG')},.8),true);
});
