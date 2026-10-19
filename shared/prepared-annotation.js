// Local preparation is not a permanent annotation or a scientific command.
export function preparedAnnotationScope(userId,workspaceId,state,mode){
  const tool=['pin','text','highlight','select'].includes(mode)?mode:'pin';
  return {owner:userId&&workspaceId?JSON.stringify([userId,workspaceId]):null,
    panel:'prepared-annotation:'+encodeURIComponent(JSON.stringify([state.genome,state.chrom,state.start,tool]))};
}
export function preparedAnnotationLabel(label,prepared,offset){
  return (label??prepared)||`Between ${offset} and ${offset+1}`;
}
