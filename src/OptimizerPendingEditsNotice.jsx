import React from 'react';
/** Presentation metadata only; the original field buffer owns validity and return. */
export default function OptimizerPendingEditsNotice({count,onReturn}){
 if(!Number.isSafeInteger(count)||count<=0)return null;
 return <aside className="optimizer-pending-edits" aria-label="Pending structured edits">
  <p role="status">{count} pending structured {count===1?'edit':'edits'}. Run uses the current JSON input. Apply pending edits in their structured controls; use Update where shown.</p>
  <button type="button" onClick={onReturn}>Return to pending edit section</button>
 </aside>;
}
