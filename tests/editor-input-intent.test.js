import test from 'node:test';import assert from 'node:assert/strict';
import {nativeEditorIntent,correctionEditorPreview} from '../shared/editor-input-intent.js';
import {validEditorPreview,changeEditorPreviewReplacement} from '../shared/editor-logical-target.js';

for(const [type,start,end] of [
 ['deleteWordBackward',2,4],['deleteWordForward',4,6],
 ['deleteSoftLineBackward',2,4],['deleteSoftLineForward',4,6],
 ['deleteHardLineBackward',2,4],['deleteHardLineForward',4,6],
])test(`native ${type} uses observed removed length at captured caret in repeated DNA`,()=>{
 assert.deepEqual(nativeEditorIntent('AAAAAAAA','AAAAAA',{value:'AAAAAAAA',start:4,end:4,type}),{start,end,raw:'',valid:true,sequence:''});
});

test('directional deletion receipt must exactly explain the observed value and preserve explicit selection',()=>{
 assert.deepEqual(nativeEditorIntent('AACCGGTT','AATT',{value:'AACCGGTT',start:6,end:6,type:'deleteWordBackward'}),{start:2,end:6,raw:'',valid:true,sequence:''});
 assert.deepEqual(nativeEditorIntent('AACCGGTT','AATT',{value:'AACCGGTT',start:2,end:2,type:'deleteWordForward'}),{start:2,end:6,raw:'',valid:true,sequence:''});
 assert.deepEqual(nativeEditorIntent('AAAAAAAA','AAAAAA',{value:'AAAAAAAA',start:2,end:4,type:'deleteWordForward'}),{start:2,end:4,raw:'',valid:true,sequence:''});
 // An incoherent/stale capture cannot lend its caret to unrelated observed text.
 assert.deepEqual(nativeEditorIntent('AACCGGTT','AACCTT',{value:'AACCGGTT',start:2,end:2,type:'deleteWordBackward'}),{start:4,end:6,raw:'',valid:true,sequence:''});
 assert.deepEqual(nativeEditorIntent('AACCGGTT','AACCTT',{value:'old',start:2,end:2,type:'deleteWordBackward'}),{start:4,end:6,raw:'',valid:true,sequence:''});
});
test('invalid native input retains captured repeated-base target and raw inserted caret context',()=>{
 const value=nativeEditorIntent('AAAA','AAu-AA',{value:'AAAA',start:2,end:2,type:'insertText'});assert.deepEqual(value,{start:2,end:2,raw:'u-',valid:false,sequence:'U-'});
 const preview=correctionEditorPreview({context:{owner:'w',identity:'custom:x:0:+',sequence:'AAAA',revision:'r'},start:2,end:2,raw:value.raw,strand:'+',caret:{start:1,end:1}});assert.equal(preview.replacementDraft,'u-');assert.deepEqual(preview.reviewCaret,{start:1,end:1});assert.deepEqual(preview.canonicalRange,{start:2,end:2});assert.equal(validEditorPreview(preview),false);assert.equal(validEditorPreview(changeEditorPreviewReplacement(preview,'AC')),true);
});
test('invalid pasted multiline string and reverse target remain exact and inert',()=>{
 const raw='aU\r\n- t',preview=correctionEditorPreview({context:{owner:'w',identity:'custom:x:0:-',sequence:'AACCGGTT',revision:'r'},start:1,end:4,raw,strand:'-'});
 assert.equal(JSON.parse(JSON.stringify(preview)).replacementDraft,raw);assert.deepEqual(preview.canonicalRange,{start:4,end:7});assert.equal(preview.payload.sequence,'');assert.equal(validEditorPreview(preview),false);const corrected=changeEditorPreviewReplacement(preview,'ac');assert.equal(corrected.payload.sequence,'AC');assert.deepEqual(corrected.canonicalRange,preview.canonicalRange);assert.equal(validEditorPreview(corrected),true);
});
test('valid typing/deletion semantics unchanged; Unicode uppercase expansion is not valid DNA',()=>{
 assert.deepEqual(nativeEditorIntent('AACG','AaCG',{value:'AACG',start:1,end:2,type:'insertText'}),{start:1,end:2,raw:'a',valid:true,sequence:'A'});
 assert.deepEqual(nativeEditorIntent('AAAA','AAA',{value:'AAAA',start:2,end:2,type:'deleteContentBackward'}),{start:1,end:2,raw:'',valid:true,sequence:''});
 assert.equal(nativeEditorIntent('AA','AßA',{value:'AA',start:1,end:1,type:'insertText'}).valid,false);
 assert.deepEqual(nativeEditorIntent('AACG','AAUCG',null),{start:2,end:2,raw:'U',valid:false,sequence:'U'});
});
