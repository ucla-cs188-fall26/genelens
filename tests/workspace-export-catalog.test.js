import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {describeWorkspaceExports,workspaceExportGroups} from '../shared/workspace-export-catalog.js';

function fixture(){
 const initial=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'original',start:7,sequence:'ACGT',source:'SIMULATED',tracks:[]}});
 const event={id:'edit-one',type:'edit',payload:{start:0,end:1,sequence:'TT'}};
 return {id:'export-source',initial,state:applyAction(initial,event),revision:1,events:[event]};
}
test('catalog names every required export family without generating artifacts',()=>{
 assert.deepEqual(workspaceExportGroups,['Workspace','Selected evidence','Sequence','Analysis run','Recovery originals']);
 const work=fixture(),before=structuredClone(work),rows=describeWorkspaceExports({work});
 assert.deepEqual(rows.map(row=>row.id),['export.workspace','export.fasta','export.annotations','export.vcf']);
 assert.deepEqual(work,before);assert.equal(rows.find(row=>row.id==='export.fasta').scope.length,work.state.sequence.length);
 assert.ok(rows.every(row=>row.scope.workspaceId===work.id&&row.scope.contig==='original'&&row.scope.revision===1));
 assert.equal(rows[0].description.includes('External evidence is not an atomic snapshot'),true);
 assert.equal(rows[3].description.includes('no inferred genotype'),true);
});
test('historical sequence metadata follows the original replay export while archive retains full workspace revision',()=>{
 const work=fixture(),rows=describeWorkspaceExports({work,historyIndex:0,draft:{owner:work.id,text:'unapplied'}});
 assert.equal(rows[1].scope.length,4);assert.equal(rows[1].scope.revision,0);assert.match(rows[1].description,/Historical working construct · revision 0/);
 assert.match(rows[0].description,/Full recorded workspace through revision 1; viewed historical revision 0/);
 assert.match(rows[0].description,/Includes the retained local DNA draft as unapplied data/);
 assert.match(rows[1].description,/Excludes reference browsing and unsaved DNA drafts/);
});
test('foreign drafts are excluded and malformed historical snapshots do not gain an export descriptor',()=>{
 const work=fixture();assert.match(describeWorkspaceExports({work,draft:{owner:'foreign'}})[0].description,/No retained local DNA draft/);
 assert.throws(()=>describeWorkspaceExports({work,historyIndex:2}),/Invalid historical/);
});
