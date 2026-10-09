import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runResearch,cancelResearch} from '../server/research.js';
test('research cancellation is workspace scoped and can stop queued startup',async()=>{
 const result=runResearch('nanopore',{config:{duration:10}},{workspaceId:'workspace-a',runId:'cancel-test'});
 assert.equal((await cancelResearch('workspace-b','cancel-test')).status,'not-running');
 assert.equal((await cancelResearch('workspace-a','cancel-test')).status,'cancelled');
 const completed=await result;assert.equal(completed.status,'cancelled');assert.equal(completed.manifest.status,'cancelled');
 assert.equal(completed.manifest.id,'cancel-test');assert.equal((await cancelResearch('workspace-a','cancel-test')).status,'not-running');
});
