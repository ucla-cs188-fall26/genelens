import test from 'node:test';
import assert from 'node:assert/strict';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
const work=()=>({id:'owner-A',revision:2,events:[{id:'load-1',type:'load'},{id:'view-2',type:'view'}],state:{genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT',reference:'ACGT',sequenceRevision:{id:'revision-A'},sourceManifest:{release:'release-A'}}});
test('complete canonical prefix accepts unchanged source and actual view-style ACK, never source-event ABA',()=>{
 const original=work(),guard=createSettingsSourceGuard(original);assert.equal(guard(original),true);
 const view={...original,revision:3,events:[...original.events,{id:'view-3',type:'view'}],state:{...original.state,view:{center:3,span:2}}};assert.equal(guard(view),true);
 for(const type of ['edit','batch','load','restore'])assert.equal(guard({...view,revision:4,events:[...view.events,{id:type+'-4',type}]}),false,type+' returning to identical DNA must not revive a pending intent');
 for(const field of ['genome','chrom','start','sequence','reference'])assert.equal(guard({...original,state:{...original.state,[field]:'changed'}}),false,field);
 assert.equal(guard({...original,state:{...original.state,sequenceRevision:{id:'revision-B'}}}),false);
 assert.equal(guard({...original,state:{...original.state,sourceManifest:{release:'release-B'}}}),false);
});
test('truncated, absent, sparse or rewritten captured/current prefix never certifies no source changes',()=>{
 const original=work(),guard=createSettingsSourceGuard(original);
 for(const invalid of [{...original,events:undefined},{...original,events:[]},{...original,events:[original.events[1]]},{...original,events:[{id:'foreign',type:'load'},original.events[1]]},{...original,revision:3},{...original,revision:3,events:[...original.events,,]},{...original,revision:3,events:[...original.events,{}]},{...original,revision:1},{...original,id:'owner-B'}])assert.equal(guard(invalid),false);
 for(const invalid of [{...original,events:undefined},{...original,events:[original.events[0]]},{...original,events:[,original.events[1]]},{...original,revision:-1},{...original,revision:NaN}])assert.equal(createSettingsSourceGuard(invalid)(original),false);
});
test('guard snapshots complete prefix IDs and effective source-version precedence',()=>{
 const original=work();original.state.sourceVersion='explicit';const guard=createSettingsSourceGuard(original);
 assert.equal(guard({...original,state:{...original.state,sourceManifest:{release:'lower-precedence-change'}}}),true);
 assert.equal(guard({...original,state:{...original.state,sourceVersion:'new-explicit'}}),false);
 original.events[0]={id:'rewritten-load',type:'load'};assert.equal(guard(original),false,'in-place prefix replacement cannot rewrite captured authority');
});
