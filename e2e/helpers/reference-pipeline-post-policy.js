// Restrictive TEST fixture policy, not production authorization.
export function referencePipelinePostKind(path,body,{phase,workspaceId}={}){
 if(!body||typeof body!=='object'||Array.isArray(body))return null;
 const empty=Object.keys(body).length===0;
 if(path==='/api/auth/logout')return phase==='signed-in'&&empty?'logout':null;
 if(path==='/api/auth/guest')return phase==='signed-out'&&empty?'guest':null;
 if(phase==='signed-in'&&typeof workspaceId==='string'&&workspaceId&&path===`/api/workspaces/${workspaceId}/events`&&['browse','view'].includes(body.type)&&typeof body.id==='string'&&!!body.id&&Number.isInteger(body.revision)&&body.revision>=0&&body.payload&&typeof body.payload==='object'&&!Array.isArray(body.payload))return 'event';
 return null;
}
