import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
// Formatting fixture only. Actual scientific residue enumeration, mappings,
// +/-strand and retained inventories remain covered by the original suite.
test('actual residue presentation distinguishes one-based bases, unmapped null and absent metadata without inventing insertion or reference origin',()=>{
 const residue=Object.freeze({index:1,codon:'NNN',aminoAcid:'X',bases:[{working:0,source:100},{working:null,source:null},{}]}),result={transcript:{residues:[residue],origin:{genome:'custom',chrom:'declared',start:100,revision:'r'},transcript:{strand:'+'}}},before=JSON.stringify(result);
 return mountedChrome('WorkingTranscriptDisclosure',{result},async({env})=>{const nodes=env.nativeNodes(),row=nodes.find(node=>node.tag==='li');assert.match(chromeText(row),/working sequence-local bases \[1, no working coordinate, not recorded\]/);assert.match(chromeText(row),/original source bases \[101, no source coordinate, not recorded\]/);assert.doesNotMatch(chromeText(row),/inserted|reference\]/);assert.ok(nodes.some(node=>node.tag==='summary'&&chromeText(node)==='Native zero-based residue mapping'));assert.ok(nodes.some(node=>node.tag==='p'&&chromeText(node)==='Working [0, null, undefined] · source [100, null, undefined]'));assert.equal(JSON.stringify(result),before);},{componentExport:'ResidueMappings'});
});
