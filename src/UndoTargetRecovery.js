import React from 'react';

/** The controller owns the literal restore callback and revalidates it on use. */
export default function UndoTargetRecovery({recovery}){
 if(!recovery)return null;
 return React.createElement('div',{role:'status','aria-label':'Undo target recovery',className:'notice'},
  recovery.reason,
  recovery.status==='available'&&typeof recovery.restore==='function'
   ?React.createElement('button',{type:'button',onClick:()=>recovery.restore()},'Restore undo target')
   :null);
}
