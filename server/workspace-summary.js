/** One projection for collection summaries and committed read metadata. */
export function workspaceSummary(workspace){
  return {id:workspace.id,name:workspace.state?.name,revision:workspace.revision,updatedAt:workspace.updatedAt,owner:workspace.owner,members:workspace.members?.length||0};
}
export function committedWorkspaceMetadata(workspace){
  for(const value of [workspace.id,workspace.owner,workspace.state?.name])if(value!==undefined&&typeof value!=='string')throw new Error('Invalid committed workspace summary text.');
  for(const value of [workspace.revision,workspace.updatedAt])if(value!==undefined&&(!Number.isFinite(value)||value<0))throw new Error('Invalid committed workspace summary number.');
  if(workspace.members!==undefined&&(!Array.isArray(workspace.members)||workspace.members.some(id=>typeof id!=='string')))throw new Error('Invalid committed workspace members.');
  return Object.freeze({summary:Object.freeze(workspaceSummary(workspace)),memberIds:Object.freeze([...(workspace.members||[])]),sequenceLength:typeof workspace.state?.sequence==='string'?workspace.state.sequence.length:0});
}
export function publicWorkspaceMembers(workspace,getUser,publicUser){
  return workspace.members.map(getUser).filter(Boolean).map(publicUser);
}
