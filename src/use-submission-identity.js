import { useWorkspaceField } from './use-workspace-field.js';
import { canonicalInput } from '../shared/analysis-run.js';
import { useRef } from 'react';
import { submissionDefinitelyRejected } from '../shared/submission-identity.js';

export function useSubmissionIdentity(workspaceId, action) {
  const [pending,setPending]=useWorkspaceField(workspaceId,'submissions',action,null);
  const pendingRef=useRef(pending); pendingRef.current=pending;
  return {
    begin(input,authorization={trigger:'user'}) {
      const key=canonicalInput({input,authorization});
      if(pendingRef.current?.key===key)return {...authorization,requestId:pendingRef.current.requestId};
      const requestId=crypto.randomUUID();pendingRef.current={key,requestId};setPending(pendingRef.current);return {...authorization,requestId};
    },
    acknowledged(){pendingRef.current=null;setPending(null);},
    rejected(error){if(submissionDefinitelyRejected(error)){pendingRef.current=null;setPending(null);}},
  };
}
