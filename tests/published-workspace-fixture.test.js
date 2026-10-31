import test from 'node:test';
import assert from 'node:assert/strict';
import {publishedWorkspaceFixtureResponse,fulfillPublishedWorkspaceFixture} from '../e2e/helpers/published-workspace-fixture.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER,ACTION_ACK_SHAPE_HEADER} from '../server/workspace-json-publication.js';
test('controlled workspace fixture uses original server serialization and exact accounting bytes once',()=>{
 const value={id:'workspace',members:['actor'],revision:0,state:{sequence:'AACCGGTT',view:{unknown:['full',null,'\u{1f9ec}']}}},expected=JSON.stringify(value);let calls=0;const response=publishedWorkspaceFixtureResponse({toJSON(){calls++;return value;}});
 assert.equal(calls,1);assert.equal(response.body,expected);assert.deepEqual(JSON.parse(response.headers[WORKSPACE_SHAPE_HEADER]),workspaceJSONShape(expected));assert.equal(response.headers['Content-Type'],'application/json');assert.equal(response.headers[ACTION_ACK_SHAPE_HEADER],undefined);assert.equal(value.state.view.unknown[2],'\u{1f9ec}');
});
test('controlled full acknowledgement preserves original complete workspace/event packet',async()=>{
 const value={workspace:{id:'workspace',revision:1,state:{sequence:'FULL',unknown:{all:[1,2,3]}}},event:{id:'event',type:'view',revision:1,payload:{center:4}}};let received;await fulfillPublishedWorkspaceFixture({fulfill(options){received=options;}},value,'actionAck');
 assert.deepEqual(JSON.parse(received.body),value);assert.equal(Object.hasOwn(received,'json'),false);assert.deepEqual(JSON.parse(received.headers[ACTION_ACK_SHAPE_HEADER]),workspaceJSONShape(received.body));assert.equal(received.headers[WORKSPACE_SHAPE_HEADER],undefined);
});
