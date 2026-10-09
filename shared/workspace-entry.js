/** Match the server's workspace-list summary without carrying document DNA,
 * roles or an invitation token into navigation presentation state. */
export function withJoinedWorkspace(workspaces,joined){
  const summary={id:joined.id,name:joined.state.name,revision:joined.revision,updatedAt:joined.updatedAt,owner:joined.owner,members:joined.members.length};
  return [summary,...workspaces.filter(item=>item.id!==joined.id)];
}
