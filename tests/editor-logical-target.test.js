import test from 'node:test';import assert from 'node:assert/strict';
import {clippedEditorTarget,editorTargetMatches,editorTransaction,validEditorPreview,changeEditorPreviewReplacement,editorReviewCaret,retainEditorPreviewCaret} from '../shared/editor-logical-target.js';
import {reverseComplement} from '../shared/model.js';
test('400-base external selection remains whole despite140 visible selected characters',()=>{
 const target=clippedEditorTarget({start:100,end:500},40,200);assert.deepEqual(target,{start:100,end:500});
 const dna='ACGT'.repeat(200),next=dna.slice(0,target.start)+'TT'+dna.slice(target.end);assert.equal(next.length,402);assert.equal(next,dna.slice(0,100)+'TT'+dna.slice(500));
 assert.equal(clippedEditorTarget({start:100,end:200},40,200),null);
});
test('reverse400-base target converts full interval and complete inserted string once',()=>{
 const dna='AACG'.repeat(200),display=reverseComplement(dna),canonical={start:100,end:500};
 const target=clippedEditorTarget({start:dna.length-canonical.end,end:dna.length-canonical.start},260,200);
 assert.deepEqual(target,{start:300,end:700});const next=display.slice(0,target.start)+'AC'+display.slice(target.end);
 assert.equal(reverseComplement(next),dna.slice(0,100)+'GT'+dna.slice(500));
});
test('preview cannot apply after DNA, revision, source, owner or orientation changes',()=>{
 const context={sequence:'ACGT',identity:'custom:x:0:+',revision:'r1',sourceVersion:'v1',owner:'w'};assert.equal(editorTargetMatches({...context},context),true);
 for(const key of Object.keys(context))assert.equal(editorTargetMatches(context,{...context,[key]:'changed'}),false);
});
test('paste and bulk transactions are separate from preceding and subsequent typing',()=>{
 let id=0;const makeId=()=>String(++id),first=editorTransaction(null,0,false,makeId),typing=editorTransaction(first.next,100,false,makeId);
 assert.equal(typing.id,first.id);const paste=editorTransaction(typing.next,150,true,makeId),after=editorTransaction(paste.next,160,false,makeId);
 assert.notEqual(paste.id,typing.id);assert.equal(paste.next,null);assert.notEqual(after.id,paste.id);
});
test('persisted proposals validate full source-bound shape and reverse coordinates before use',()=>{
 const preview={schema:'biolens-native-edit-preview/1',payload:{start:100,end:500,sequence:'AC'},position:102,context:{owner:'w',identity:'custom:x:0:+',sequence:'AACG'.repeat(200),revision:'r'},canonicalRange:{start:100,end:500},strand:'+'};
 assert.equal(validEditorPreview(JSON.parse(JSON.stringify(preview))),true);
 for(const invalid of [null,{},[],{...preview,schema:'other'},{...preview,context:null},{...preview,payload:{...preview.payload,end:801}},{...preview,canonicalRange:{start:300,end:700}},{...preview,strand:'-'}])assert.equal(validEditorPreview(invalid),false);
 assert.equal(validEditorPreview({...preview,strand:'-',canonicalRange:{start:300,end:700}}),true);
 const edited=changeEditorPreviewReplacement(preview,'ac');assert.equal(edited.payload.sequence,'AC');assert.equal(validEditorPreview(edited),true);assert.deepEqual(edited.context,preview.context);assert.deepEqual(edited.canonicalRange,preview.canonicalRange);
 const invalid=changeEditorPreviewReplacement(edited,'ACU-');assert.equal(invalid.replacementDraft,'ACU-');assert.equal(validEditorPreview(invalid),false);assert.deepEqual(invalid.payload,edited.payload);
 const oversized=changeEditorPreviewReplacement(edited,'A'.repeat(100000));assert.equal(oversized.replacementDraft.length,100000);assert.deepEqual(oversized.payload,edited.payload);assert.equal(validEditorPreview(oversized),false);const corrected=changeEditorPreviewReplacement(oversized,'T');assert.equal(validEditorPreview(corrected),true);assert.equal(corrected.payload.sequence,'T');
});
test('selection during pending application cannot invalidate acknowledgment clear identity',()=>{
 const preview={payload:{sequence:'AC'},reviewCaret:{start:2,end:2}},captured=preview;
 const current=retainEditorPreviewCaret(preview,{start:0,end:1},{pending:true});assert.equal(current,captured);assert.equal(current===captured?null:current,null);
 assert.equal(retainEditorPreviewCaret(preview,{start:0,end:1},{readOnly:true}),preview);
 const moved=retainEditorPreviewCaret(preview,{start:0,end:1});assert.notEqual(moved,preview);assert.equal(moved.payload,preview.payload);assert.deepEqual(moved.reviewCaret,{start:0,end:1});
});
test('persisted caret is clamped to finite integer native text bounds',()=>{
 assert.deepEqual(editorReviewCaret({start:NaN,end:Infinity},4),{start:4,end:4});assert.deepEqual(editorReviewCaret({start:-4,end:99},4),{start:0,end:4});assert.deepEqual(editorReviewCaret({start:3.5,end:1},4),{start:1,end:4});assert.deepEqual(editorReviewCaret(null,4),{start:4,end:4});assert.deepEqual(editorReviewCaret({start:3,end:2},4),{start:2,end:3});
});
