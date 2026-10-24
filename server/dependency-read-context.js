// Private finite request intent. This is neither a UI-click proof nor a new
// permission grant; canonical workspace READ and source validation stay required.
const issued=new WeakSet(),demands=new WeakMap();
const bad=message=>Object.assign(Error(message),{status:400});
export function resolveDependencyReadContext(req,{session,readDependencyWorkspace},route){
 if(!Object.hasOwn(req.query,'context'))return null;
 const context=req.query.context,id=req.query.workspaceId;
 if((route==='track'?context!=='selected-evidence':context!=='transcript-tool'||req.query.purpose!=='transcript-flank'||req.query.tracks!=='false'||req.query.hubUrl!==undefined)||typeof id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(id))throw bad('Unsupported dependency context or workspace identity.');
 for(const key of ['priority','rank','actor','actorId','account','principal','userId'])if(Object.hasOwn(req.query,key))throw bad('Dependency scheduling authority is server-owned.');
 const start=Number(req.query.start),end=Number(req.query.end);if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>5000000000)throw bad('Dependency coordinates must be safe ordered source bounds.');
 const current=session(req);if(!current)throw Object.assign(Error('A verified session is required for dependency context.'),{status:401});
 if(typeof readDependencyWorkspace!=='function')throw Object.assign(Error('Workspace dependency access is unavailable.'),{status:503});
 const identity=Object.freeze({userId:current.userId,token:current.token});
 readDependencyWorkspace(req,identity,id);
 const value=Object.freeze({identity,context,isCurrent(){try{const next=session(req);if(!next||next.userId!==identity.userId||next.token!==identity.token)return false;readDependencyWorkspace(req,identity,id);return true;}catch{return false;}}});issued.add(value);return value;
}
export function bindDependencyReadContext(demand,context){
 if(!context)return demand;if(!issued.has(context))throw TypeError('Canonical dependency context required.');
 demands.set(demand,context.context);demand.isCurrent=context.isCurrent;return demand;
}
export function hasDependencyReadContext(demand,context){return demands.get(demand)===context;}
