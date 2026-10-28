const stringify=JSON.stringify,encode=encodeURIComponent;
/** Wire metadata only; this path grants no source ownership or actor authority. */
export function ownedEventReadPath(workspaceId,eventId,parentRevision){
 if(typeof workspaceId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(workspaceId)||typeof eventId!=='string'||!eventId||eventId.length>80||!Number.isSafeInteger(parentRevision)||parentRevision<0||parentRevision>=Number.MAX_SAFE_INTEGER)throw TypeError('Exact workspace/event identity and source parent required.');
 return '/workspaces/'+workspaceId+'/event?identity='+encode(stringify(eventId))+'&parentRevision='+parentRevision;
}
export function ownedNextEventReadPath(workspaceId,parentRevision){
 if(typeof workspaceId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(workspaceId)||!Number.isSafeInteger(parentRevision)||parentRevision<0||parentRevision>=Number.MAX_SAFE_INTEGER)throw TypeError('Exact workspace identity and source parent required.');
 return '/workspaces/'+workspaceId+'/event?parentRevision='+parentRevision;
}
