import React from 'react';
import {useRecoveryOverview} from './recovery-overview-context.js';
import WorkspaceCommandButton from './WorkspaceCommandButton.jsx';
export default function RecoveryAttentionBadge({commands}){
 const overview=useRecoveryOverview();if(!overview)return null;
 const snapshot=overview.snapshot,saving=snapshot.groups.saving.items.length>0,retained=snapshot.groups.retainedDrafts.items.length>0||snapshot.groups.archived.items.length>0;
 if(!snapshot.attention&&!saving&&!retained)return null;
 const label=snapshot.status==='unavailable'?'Recovery inventory unavailable':snapshot.attention?'Review recovery':saving?'Original operations pending':'Retained recovery data';
 return <span className="recovery-attention-badge"><WorkspaceCommandButton commandId="recovery.open" commands={commands} label={label}/></span>;
}
