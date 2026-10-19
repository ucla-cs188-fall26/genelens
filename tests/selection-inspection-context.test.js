import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,replay} from '../shared/model.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {inspectionSelectionContext} from '../shared/selection-source-context.js';

const load={id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:'ACGTACGTACGT',source:'UCSC'}};
const edit={id:'insert',type:'edit',payload:{start:0,end:0,sequence:'GG'}};
const loaded=()=>applyAction(initialState(),load);
const inspection=(domain='reference',genome='hg19')=>({id:'pick',type:'selection',payload:{start:1002,end:1006,name:'Foreign source feature',sourceContext:{inspectionOnly:true,domain,genome,chrom:'chr1',start:1002,end:1006,sourceVersion:'SOURCE-v1'}}});

test('explicit foreign reference/custom inspection survives working edits without transforming its source coordinates',()=>{
 for(const [domain,genome] of [['reference','hg19'],['reference','hg38'],['project','custom']]){
  const pick=inspection(domain,genome),before=applyAction(loaded(),pick),after=applyAction(before,edit);
  assert.equal(after.sequence,'GGACGTACGTACGT');assert.deepEqual(after.selection,before.selection);assert.deepEqual(after.selection.sourceContext,pick.payload.sourceContext);
  assert.equal(after.selection.kind,undefined);assert.equal(after.selection.segments,undefined,'Inspection does not acquire working anchor segments');
  assert.deepEqual(replay(initialState(),[load,pick,edit]).selection,after.selection);
  const bundle={format:'biolens-project',workspace:{initial:initialState(),state:after,events:[load,pick,edit]}};
  assert.deepEqual(validateProjectBundle(bundle).workspace.state.selection,after.selection);
  const imported=validateProjectBundle({state:before}).state;assert.deepEqual(applyAction(imported,edit).selection,before.selection,'Validated inert archive context survives its subsequent working edit');
  const restored=applyAction(after,{id:'restore',type:'restore',payload:{state:before}});assert.deepEqual(restored.selection,before.selection);
  assert.equal(applyAction(after,{...load,id:'replacement'}).selection,null,'Load still deliberately clears selection');
 }
});

test('contextless legacy and typed local selections retain established working edit mapping',()=>{
 const state=loaded();
 const legacy=applyAction(state,{id:'local',type:'selection',payload:{start:1002,end:1006,name:'Local'}});
 assert.deepEqual(applyAction(legacy,edit).selection,{start:1004,end:1008,name:'Local'});
 const typed=applyAction(state,{id:'typed',type:'selection',payload:{kind:'interval',start:2,end:6,name:'Typed'}});
 const mapped=applyAction(typed,edit).selection;assert.equal(mapped.start,4);assert.equal(mapped.end,8);assert.equal(mapped.domain,'project');
 assert.equal(applyAction(applyAction(state,{id:'outside',type:'selection',payload:{start:2000,end:2002}}),edit).selection,null,'Old invalid legacy selection still fails closed');
});

test('known old reference-context events migrate explicitly without inferring foreign identity',()=>{
 const old=inspection();delete old.payload.sourceContext.inspectionOnly;
 const replayed=replay(initialState(),[load,old,edit]);assert.equal(replayed.sequence,'GGACGTACGTACGT');assert.deepEqual(replayed.selection.sourceContext,{...old.payload.sourceContext,inspectionOnly:true});assert.equal(replayed.selection.start,1002);
 const oldState={...loaded(),selection:{start:1002,end:1006,name:'Legacy reference',sourceContext:old.payload.sourceContext}};
 const bundle=validateProjectBundle({state:oldState,events:[old]});assert.deepEqual(applyAction(bundle.state,edit).selection.sourceContext,replayed.selection.sourceContext);
 const unsupported=structuredClone(old);unsupported.payload.sourceContext.domain='project';assert.throws(()=>applyAction(loaded(),unsupported),/inspection selection/);
});

test('explicit inspection boundary preserves exact zero-length position across model replay edit and import',()=>{
 const event=inspection();event.payload.end=event.payload.start;event.payload.sourceContext.end=event.payload.start;
 const selected=applyAction(loaded(),event),edited=applyAction(selected,edit);
 assert.equal(edited.sequence,'GGACGTACGTACGT');assert.equal(edited.selection.start,1002);assert.equal(edited.selection.end,1002);assert.deepEqual(edited.selection,selected.selection);
 assert.deepEqual(replay(initialState(),[load,event,edit]).selection,selected.selection);
 const imported=validateProjectBundle({state:selected,events:[event]}).state;assert.deepEqual(applyAction(imported,edit).selection,selected.selection);
 const legacy=structuredClone(event);delete legacy.payload.sourceContext.inspectionOnly;assert.throws(()=>applyAction(loaded(),legacy),/inspection selection/,'Old reference interval migration cannot invent boundary intent');
 assert.throws(()=>applyAction(loaded(),{...event,payload:{...event.payload,kind:'boundary'}}),/inspection selection/,'Inspection is not a typed working anchor');
});

test('inspection source metadata rejects malformed, oversized, contradictory and typed-anchor payloads',()=>{
 const valid=inspection().payload;
 const invalid=[{inspectionOnly:false},{domain:'unknown'},{genome:''},{chrom:'x\n'},{start:1003},{end:1002},{end:6e9},{sourceVersion:{}},{sourceVersion:'X'.repeat(1025)},{arbitrary:{large:'not allowed'}}];
 for(const patch of invalid){const payload={...valid,sourceContext:{...valid.sourceContext,...patch}};assert.throws(()=>applyAction(loaded(),{id:'bad',type:'selection',payload}),/inspection selection/);}
 assert.throws(()=>inspectionSelectionContext({...valid,kind:'interval'}),/inspection selection/);
 assert.throws(()=>inspectionSelectionContext({...valid,sourceContext:null}),/inspection selection/);
 const state=applyAction(loaded(),inspection());state.selection.sourceContext.genome='';assert.throws(()=>validateProjectBundle({state}),/inspection selection/);
 const bundle={state:loaded(),events:[{...inspection(),payload:{...valid,sourceContext:{...valid.sourceContext,inspectionOnly:false}}}]};assert.throws(()=>validateProjectBundle(bundle),/inspection selection/);
});
