import React from 'react';
import {useTutorialInvitation} from './use-tutorial-invitation.js';

export default function FirstVisitTutorialInvitation(props){
 const invitation=useTutorialInvitation(props);
 if(!invitation.offered&&!invitation.notice)return null;
 return <aside className="tutorial-invitation" data-tutorial-invitation="" aria-label="Optional task guide invitation">
  {invitation.offered&&<>
   <p>Want a guide for your task? Choose your goals, or keep exploring. Help remains available whenever you need it.</p>
   <button disabled={invitation.pending} onClick={invitation.start}>Choose goals</button>
   <button disabled={invitation.pending} onClick={invitation.dismiss}>Not now</button>
  </>}
  {invitation.notice&&<p role="status">{invitation.notice}</p>}
 </aside>;
}
