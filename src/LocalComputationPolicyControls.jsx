import React, {useEffect, useState} from 'react';
import ComputationPolicyControls from './ComputationPolicyControls.jsx';
import {canonicalInput} from '../shared/analysis-run.js';

// Creating a standing policy is separate from the existing deliberate Run action.
// Consent is transient and belongs to the exact prepared dataset, never a panel.
export default function LocalComputationPolicyControls({workspaceId, action, provider, input, ...props}) {
  const [consent, setConsent] = useState(false);
  const identity = `${workspaceId}:${action}:${provider}:${canonicalInput(input)}`;
  useEffect(() => setConsent(false), [identity]);
  if (!workspaceId) return null;
  return <div>
    <label><input type="checkbox" checked={consent} disabled={props.readOnly || props.mutationsAllowed===false || !input}
      onChange={event => setConsent(event.target.checked)}/>
      Authorize local {action} computation for this prepared input when creating a policy. Outputs never apply DNA changes automatically.
    </label>
    <ComputationPolicyControls workspaceId={workspaceId} action={action} provider={provider}
      input={input} consentGranted={consent && Boolean(input)} {...props}/>
  </div>;
}
