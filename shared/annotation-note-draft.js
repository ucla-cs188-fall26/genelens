export const NOTE_DRAFT_SCHEMA='biolens-note-draft/1';
export function noteDraftRecord(identity,text,baselineLabel){
 if(!identity||!['workspaceId','userId','annotationId'].every(key=>typeof identity[key]==='string'&&identity[key].length>0)||typeof text!=='string'||text.length>2000||typeof baselineLabel!=='string'||baselineLabel.length>2000)throw new Error('Invalid annotation draft identity or text.');
 return {schema:NOTE_DRAFT_SCHEMA,identity:{...identity},text,baselineLabel};
}
export function readNoteDraft(raw,identity){
 if(raw===null)return {status:'absent'};
 try{const value=JSON.parse(raw);if(value?.schema===NOTE_DRAFT_SCHEMA&&['workspaceId','userId','annotationId'].every(key=>value.identity?.[key]===identity[key]))return {status:'known',record:noteDraftRecord(identity,value.text,value.baselineLabel)};}catch{}
 return {status:'unknown',text:raw};
}
