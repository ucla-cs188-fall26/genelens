export function resumePresentationPolicy(saved, workspace, userId) {
  if(!saved||!Number.isSafeInteger(saved.revision)||saved.genome!==workspace.state.genome||saved.chrom!==workspace.state.chrom)return {browse:false,view:false};
  const later=workspace.events.filter((event,index)=>(event.revision??index+1)>saved.revision);
  const relevant=event=>['load','restore'].includes(event.type)||(!event.userId||event.userId===userId);
  return {
    browse:!later.some(event=>relevant(event)&&['browse','load','restore'].includes(event.type)),
    view:!later.some(event=>relevant(event)&&['view','browse','load','restore'].includes(event.type)),
  };
}
