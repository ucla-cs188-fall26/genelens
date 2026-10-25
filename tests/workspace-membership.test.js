import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceHasMember} from '../shared/workspace-membership.js';
import {publicWorkspaceMembers} from '../server/workspace-summary.js';

test('actual server public member projection and canonical member IDs identify the same workspace reader',()=>{
 const canonical={members:['owner','viewer']},users={owner:{id:'owner',name:'Owner'},viewer:{id:'viewer',name:'Viewer'}};
 const publicWorkspace={members:publicWorkspaceMembers(canonical,id=>users[id],user=>({id:user.id,name:user.name}))};
 for(const workspace of [canonical,publicWorkspace]){assert.equal(workspaceHasMember(workspace,'owner'),true);assert.equal(workspaceHasMember(workspace,'viewer'),true);assert.equal(workspaceHasMember(workspace,'outsider'),false);}
 assert.equal(workspaceHasMember({owner:'owner',roles:{owner:'owner'},members:[]},'owner'),false,'roles do not manufacture membership');
});
test('missing and accessor-shaped identities cannot certify membership',()=>{
 let reads=0;const accessor={get id(){reads++;return 'owner';}},workspace={get members(){reads++;return ['owner'];}};
 for(const value of [null,{},workspace,{members:[null,{},accessor]},{members:'owner'}])assert.equal(workspaceHasMember(value,'owner'),false);
 assert.equal(reads,0);assert.equal(workspaceHasMember({members:[{id:'owner'}]},''),false);
});
