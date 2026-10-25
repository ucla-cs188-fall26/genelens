import test from 'node:test';
import assert from 'node:assert/strict';
import {viewportInkRestoreAvailability} from '../shared/viewport-ink-restore.js';

const state={genome:'custom',chrom:'ink',start:1000,sequence:'A'.repeat(100)};
const mark=patch=>({anchor:{genome:'custom',chrom:'ink',sceneLevel:'sequence',center:1050,span:96,...patch}});
const availability=(record,patch={})=>viewportInkRestoreAvailability(record,{state,historyIndex:null,current:true,...patch});
test('compatible saved locations restore only when original view bounds reproduce the exact anchor',()=>{
 assert.equal(availability(mark()).enabled,true);
 for(const patch of [{center:1001},{span:5e9},{span:5e6,sceneLevel:'sequence'},{chrom:'other'},{span:NaN}])assert.equal(availability(mark(patch)).enabled,false);
 const reference={genome:'hg38',chrom:'chr1'},record=mark({genome:'hg38',chrom:'chr1',center:100,span:96});
 assert.equal(availability(record,{state:reference,chromosomes:[{name:'chr1',size:200}]}).enabled,true);
 assert.equal(availability(mark({...record.anchor,center:180}),{state:reference,chromosomes:[{name:'chr1',size:200}]}).enabled,false);
 assert.equal(availability(mark({...record.anchor,span:5e9,center:1e10,sceneLevel:'genome'}),{state:reference}).enabled,false);
 assert.equal(availability(mark({...record.anchor,span:5e9,center:1e10,sceneLevel:'genome'}),{state:reference,readOnly:true}).enabled,true,'existing reference viewer path is local and does not clamp this valid saved anchor');
});
test('history, navigation and missing verified read connection explain unavailable restore',()=>{
 for(const patch of [{historyIndex:0},{navigationPending:true},{current:false}]){const result=availability(mark(),patch);assert.equal(result.enabled,false);assert.ok(result.reason);}
});
