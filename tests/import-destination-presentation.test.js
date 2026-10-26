import test from 'node:test';
import assert from 'node:assert/strict';
import {importDestinationPresentation as present} from '../src/import-destination-presentation.js';
const context={workspaceId:'admitted-workspace',revision:12};
test('compact VCF23770 full metadata is never replaced by its100-record preview count',()=>{
 const preview={records:Array(100).fill(null),recordCount:23770,variantCount:47540,vcfDataset:{recordCount:23770}},before=structuredClone(preview),value=present({format:'vcf',preview,context,workspaceId:'wrong-latest',revision:99});assert.equal(value.action,'Attach 23770 evidence records');assert.match(value.summary,/admitted-workspace/);assert.match(value.summary,/reviewed revision 12/);assert.doesNotMatch(value.summary,/wrong-latest|revision 99|100 evidence/);assert.match(value.summary,/does not change working DNA/);assert.deepEqual(preview,before);
});
test('unknown or inconsistent compact totals remain unavailable, never guess100 or0',()=>{
 for(const preview of [{records:Array(100),vcfDataset:{}},{records:Array(100),recordCount:undefined,vcfDataset:{recordCount:23770}},{records:Array(100),recordCount:-1},{records:Array(100),recordCount:2.5},{records:Array(100),recordCount:23770,vcfDataset:{recordCount:23771}}]){const value=present({format:'vcf',preview,context});assert.equal(value.action,'Attach evidence records (count unavailable)');assert.match(value.summary,/count unavailable/);}
 assert.equal(present({format:'vcf',preview:{records:Array(100),vcfDataset:{recordCount:23770}},context}).action,'Attach 23770 evidence records');
});
test('ordinary interval/full FASTA/project counts and unknown destination labels use only actual branches',()=>{
 assert.equal(present({format:'bed',preview:{records:[{},{}]},context}).action,'Attach 2 evidence records');assert.equal(present({format:'bed',preview:{records:[]},context}).action,'Attach 0 evidence records');assert.equal(present({format:'fasta',preview:{sequences:[{}]}}).action,'Create 1 workspace');assert.equal(present({format:'fasta',preview:{sequences:Array(101)}}).action,'Create 101 workspaces');assert.equal(present({format:'project',preview:{project:{}}}).action,'Import 1 project workspace');const unknown=present({format:'bed',preview:{records:[{}]},context:{name:'Import label is not workspace name'}});assert.match(unknown.summary,/identity unavailable/);assert.match(unknown.summary,/revision unavailable/);assert.doesNotMatch(unknown.summary,/Import label/);
});
