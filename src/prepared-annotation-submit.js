import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {createNeverIssuedFailure} from '../shared/never-issued-operation.js';

/** Bind an explicit creation to its rendered working document, not browse DNA. */
export function createPreparedAnnotationSubmitter({work,user,historyIndex,workRef,statusIdentity,loadGeneration,navigationPreviewRef,readCommittedHistory,readJournalEntries,action,isCurrentInteraction=()=>true}){
 const actor=user?.id,workspaceId=work?.id,generation=loadGeneration.current,revision=work?.revision,headId=work?.events?.at(-1)?.id??null;
 const source=work?.state,expected=source&&{genome:source.genome,chrom:source.chrom,start:source.start,sequence:source.sequence,revision:source.sequenceRevision?.id,sourceVersion:declaredSourceVersion(source)};
 const originallyViewer=work?.owner!==actor&&work?.roles?.[actor]==='viewer';
 return function submitPreparedAnnotation(type,payload,operationId,issueTicket){
  const current=workRef.current,state=current?.state,identity={operationId,userId:actor,workspaceId,type};
  const later=Number.isInteger(revision)&&Array.isArray(current?.events)?current.events.slice(revision):[];
  const valid=!!actor&&!!workspaceId&&current?.id===workspaceId&&statusIdentity.current?.userId===actor&&historyIndex===null&&readCommittedHistory()===null&&!originallyViewer&&!(current.owner!==actor&&current.roles?.[actor]==='viewer')&&loadGeneration.current===generation&&!navigationPreviewRef?.current&&expected&&state?.genome===expected.genome&&state.chrom===expected.chrom&&state.start===expected.start&&state.sequence===expected.sequence&&state.sequenceRevision?.id===expected.revision&&declaredSourceVersion(state)===expected.sourceVersion&&current.revision>=revision&&(current.events[revision-1]?.id??null)===headId&&!later.some(event=>['edit','batch','load','restore'].includes(event.type));
  if(!isCurrentInteraction()||!valid){const message='The annotation context changed before submission. Review the original preparation.';return Promise.reject(issueTicket?createNeverIssuedFailure(message,{ticket:issueTicket,identity,readJournalEntries:()=>readJournalEntries({workspaceId,userId:actor})}):Error(message));}
  return action(type,payload,false,null,operationId??null,issueTicket);
 };
}
