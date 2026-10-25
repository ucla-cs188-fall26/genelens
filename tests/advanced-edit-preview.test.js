import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,canonicalEditSplice} from '../shared/model.js';
import {advancedEditPayload,prepareAdvancedEditPreview} from '../shared/advanced-edit-preview.js';
const state=()=>applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'local',start:1000,source:'SIMULATED',sequence:'AACCGGTTAACC'}});

for(const strand of ['+','-'])for(const mode of ['replace','insert','delete'])test(`${strand} ${mode}: preview preserves original submitted splice and exact canonical outcome`,()=>{
 const original=state(),range={start:2,end:5},replacementDNA=' t t\n',preview=prepareAdvancedEditPreview({mode,state:original,range,replacementDNA,strand,workspaceId:'A',revision:1}),payload=advancedEditPayload(mode,range,replacementDNA),actual=applyAction(original,{id:'actual',type:'edit',payload});
 assert.deepEqual(preview.payload,payload);assert.equal(preview.context.left+preview.inserted+preview.context.right,actual.sequence);assert.equal(preview.beforeLength,original.sequence.length);assert.equal(preview.afterLength,actual.sequence.length);assert.equal(preview.displayStrand,strand);assert.equal(preview.rawReplacement,replacementDNA);assert.equal(preview.target.absolute.start,1002);assert.equal(preview.target.absolute.end,mode==='insert'?1002:1005);assert.equal(preview.target.boundary,mode==='insert');assert.ok(Object.isFrozen(preview));assert.ok(Object.isFrozen(preview.payload));assert.equal(original.sequence,'AACCGGTTAACC');
});
test('empty replacement explicitly describes actual deletion and invalid input uses canonical original validation',()=>{
 const original=state(),preview=prepareAdvancedEditPreview({mode:'replace',state:original,range:{start:2,end:5},replacementDNA:''});assert.equal(preview.removed,'CCG');assert.equal(preview.inserted,'');assert.equal(preview.afterLength,9);
 for(const payload of [{start:-1,end:2,sequence:'A'},{start:5,end:2,sequence:'A'},{start:0,end:13,sequence:'A'},{start:0,end:1,sequence:'Z'}]){let direct;try{applyAction(original,{type:'edit',payload});}catch(error){direct=error.message;}assert.ok(direct);assert.throws(()=>canonicalEditSplice(original,payload),error=>error.message===direct);}
 assert.throws(()=>canonicalEditSplice({...original,sequence:'A'.repeat(100000)},{start:0,end:0,sequence:'A'}),/Sequence limit/);
});
test('explicit comparison reads no track/features or annotations and never fabricates missing source metadata',()=>{
 const original=state();for(const field of ['tracks','annotations','freeformAnnotations'])Object.defineProperty(original,field,{get(){throw Error('Unrelated scientific data must not be read');}});
 const preview=prepareAdvancedEditPreview({mode:'insert',state:original,range:{start:4,end:9},replacementDNA:'AC'});assert.equal(preview.inserted,'AC');assert.equal(preview.source.start,1000);
 const legacy=prepareAdvancedEditPreview({mode:'replace',state:{sequence:'AC'},range:{start:0,end:1},replacementDNA:'T',strand:'unknown'});assert.equal(legacy.source.genome,null);assert.equal(legacy.target.absolute,null);assert.equal(legacy.displayStrand,null);
});
