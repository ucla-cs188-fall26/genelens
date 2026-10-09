export function clippedEditorTarget(range,windowStart,visibleLength){
  return range&&range.end>range.start&&(range.start<windowStart||range.end>windowStart+visibleLength)?{start:range.start,end:range.end}:null;
}
export function editorTargetMatches(target,current){return !!target&&target.identity===current.identity&&target.owner===current.owner&&target.sequence===current.sequence&&target.revision===current.revision&&target.sourceVersion===current.sourceVersion;}
export function editorReviewCaret(caret,length){
 const limit=Number.isSafeInteger(length)&&length>=0?length:0;
 const bound=value=>Number.isSafeInteger(value)?Math.max(0,Math.min(limit,value)):limit;
 const start=bound(caret?.start),end=bound(caret?.end);return {start:Math.min(start,end),end:Math.max(start,end)};
}
export function retainEditorPreviewCaret(preview,caret,{pending=false,readOnly=false}={}){
 if(!preview||pending||readOnly)return preview;
 const next=editorReviewCaret(caret,(preview.replacementDraft??preview.payload?.sequence??'').length);
 return preview.reviewCaret?.start===next.start&&preview.reviewCaret?.end===next.end?preview:{...preview,reviewCaret:next};
}
export function validEditorPreview(value){
 if(!value||value.schema!=='biolens-native-edit-preview/1'||!['+','-'].includes(value.strand))return false;
 const {payload,context,canonicalRange,position}=value;
 if(value.replacementDraft!==undefined&&(typeof value.replacementDraft!=='string'||/[^ACGTRYSWKMBDHVN]/i.test(value.replacementDraft)||value.replacementDraft.toUpperCase()!==payload?.sequence))return false;
 if(!payload||!context||!canonicalRange||typeof context.owner!=='string'||typeof context.identity!=='string'||typeof context.sequence!=='string'||context.sequence.length>100000||/[^ACGTRYSWKMBDHVN]/.test(context.sequence)||typeof payload.sequence!=='string'||/[^ACGTRYSWKMBDHVN]/.test(payload.sequence))return false;
 if(!Number.isSafeInteger(payload.start)||!Number.isSafeInteger(payload.end)||payload.start<0||payload.end<payload.start||payload.end>context.sequence.length)return false;
 const nextLength=context.sequence.length-payload.end+payload.start+payload.sequence.length;
 if(nextLength>100000||!Number.isSafeInteger(position)||position<0||position>nextLength)return false;
 const expected=value.strand==='-'?{start:context.sequence.length-payload.end,end:context.sequence.length-payload.start}:payload;
 return canonicalRange.start===expected.start&&canonicalRange.end===expected.end;
}
export function changeEditorPreviewReplacement(preview,text,reviewCaret){
 const sequence=text.toUpperCase(),valid=!/[^ACGTRYSWKMBDHVN]/i.test(text)&&preview.context.sequence.length-preview.payload.end+preview.payload.start+sequence.length<=100000;
 return {...preview,replacementDraft:text,...(reviewCaret?{reviewCaret}:{}),...(valid?{payload:{...preview.payload,sequence},position:preview.payload.start+sequence.length}:{})};
}
export function editorTransaction(previous,now,atomic,makeId){
  const transaction=atomic||!previous||now-previous.time>750?{id:makeId(),time:now}:{...previous,time:now};
  return {id:transaction.id,next:atomic?null:transaction};
}
