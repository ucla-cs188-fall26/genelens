import {publicWorkspaceMembers} from '../../server/workspace-summary.js';
import {publicGenerationWorkspace} from '../../server/generation-recovery-contract.js';

// Internal persistence uses member IDs; HTTP materializes public user DTOs.
export function generationArchiveFixtureWorkspace(user,id,initial){
 const work={id,owner:user.id,name:'Generation archive fixture',initial:structuredClone(initial),state:structuredClone(initial),events:[],revision:0,members:[user.id],computationRuns:[]};
 const database={users:{[user.id]:user},sessions:{},workspaces:{[id]:work}};
 const publicWork=()=>({...publicGenerationWorkspace(work),members:publicWorkspaceMembers(work,memberId=>database.users[memberId],member=>structuredClone(member))});
 return {work,database,publicWork};
}
