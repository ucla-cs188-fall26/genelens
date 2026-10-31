// Selection hints contain no run input, output or source body. They are not READ
// authority: the panel must freshly admit the resolved current native row.
const primitive=value=>value==null?null:typeof value==='string'&&value.length<=2048||typeof value==='number'&&Number.isFinite(value)||typeof value==='boolean'?value:undefined;
function identity(row){
 const id=primitive(row?.id??row?.manifest?.id),kind=primitive(row?.kind);if(typeof id!=='string'||!id||typeof kind!=='string'||!kind)return null;
 const manifest=row?.manifest;const value=[id,kind,...['id','inputHash','modelVersion'].map(key=>primitive(manifest?.[key]))];return value.includes(undefined)?null:value;
}
function sourceIdentity(state){const value=[state?.genome,state?.chrom,state?.start,state?.source,state?.sourceVersion,state?.sequenceRevision?.id,state?.sequence?.length].map(primitive);return value.includes(undefined)?null:value;}
const same=(a,b)=>!!a&&!!b&&a.length===b.length&&a.every((value,index)=>value===b[index]);
export function savedInspectionHint(row,state,context){const run=identity(row),source=sourceIdentity(state);return run&&source?Object.freeze({run:Object.freeze(run),source:Object.freeze(source),workspaceId:context.workspaceId,actorEpoch:context.actorEpoch,mutationsAllowed:context.mutationsAllowed,kindIntent:context.kindIntent,readOnly:context.readOnly,replayRevision:context.replayRevision??null}):null;}
export function resolveSavedInspectionHint(hint,state,rows,context){
 if(!hint||hint.workspaceId!==context.workspaceId||hint.mutationsAllowed!==context.mutationsAllowed||hint.actorEpoch!==context.actorEpoch||hint.kindIntent!==context.kindIntent||hint.readOnly!==context.readOnly||hint.replayRevision!==(context.replayRevision??null)||!same(hint.source,sourceIdentity(state))||!Array.isArray(rows))return null;
 let found=null;for(let index=0;index<rows.length;index++)if(same(hint.run,identity(rows[index]))){if(found)return null;found={row:rows[index],index};}return found;
}
