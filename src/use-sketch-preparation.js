import {useEffect,useMemo,useRef,useState} from 'react';
import {useWorkspaceField,useToolDraftStatus,readWorkspaceToolDraftStatus,readWorkspaceToolField} from './use-workspace-field.js';
import {createSketchPreparationRecovery} from './sketch-preparation-recovery.js';

/** One adapter over the existing device-local field store, never a retry queue. */
export function useSketchPreparation({workspaceId,userId,kind,isCurrent,ownershipToken,readSubmissionEvidence,submissionVersion}){
 const verified=typeof workspaceId==='string'&&!!workspaceId&&typeof userId==='string'&&!!userId;
 const owner=JSON.stringify([userId??null,workspaceId??null]);
 const panel='sketch-preparation:'+kind+(verified?'':':replay');
 const [value,setValue]=useWorkspaceField(owner,panel,'input',null);
 const storageStatus=useToolDraftStatus(owner),latest=useRef(null);latest.current={isCurrent,readSubmissionEvidence};
 const [evidenceError,setEvidenceError]=useState('');
 const recovery=useMemo(()=>verified?createSketchPreparationRecovery({identity:{workspaceId,userId},kind,read:()=>readWorkspaceToolField(owner,panel,'input',null),update:setValue,readStorageStatus:()=>readWorkspaceToolDraftStatus(owner),isCurrent:()=>isCurrent?.()!==false}):null,[owner,panel,kind,verified,setValue,ownershipToken]);
 useEffect(()=>{setEvidenceError('');if(!recovery||!latest.current.readSubmissionEvidence)return;try{const evidence=latest.current.readSubmissionEvidence({workspaceId,userId});if(evidence)recovery.reconcile(evidence);}catch(error){setEvidenceError('Recovery status unavailable: '+error.message);}},[recovery,value,submissionVersion,workspaceId,userId]);
 return {recovery,parsed:recovery?.read()??{status:'absent'},storageStatus,verified,evidenceError};
}
