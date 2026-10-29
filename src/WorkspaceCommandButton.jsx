import React,{useId} from 'react';
export default function WorkspaceCommandButton({commandId,commands,label,className,icon:Icon,...props}){
 const reasonId=useId();let command;try{command=commands.resolve(commandId);}catch{}
 const enabled=command?.id===commandId&&command.enabled===true,reason=enabled?null:command?.disabledReason||'This command is unavailable in the current context.';
 return <span className="workspace-command-control">{Icon&&<span className="workspace-command-icon" aria-hidden="true"><Icon size={16}/></span>}<button {...props} className={className} type="button" aria-disabled={!enabled} aria-describedby={reason?reasonId:undefined} title={command?.path} onClick={()=>commands.invoke(commandId)}>{label||command?.label||commandId}</button>{reason&&<small id={reasonId} className="workspace-command-reason">{reason}</small>}</span>;
}
