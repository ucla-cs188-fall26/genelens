import {sendWorkspaceJSON,sendActionAckJSON} from '../../server/workspace-json-publication.js';

// Opt-in CONTROLLED HTTP fixture producer, never a production/source registrar.
// Exercise the original server serializer/accounting header on the exact bytes
// Playwright sends. Invalid/missing-header source tests deliberately do not use it.
export function publishedWorkspaceFixtureResponse(value,kind='workspace'){
 if(kind!=='workspace'&&kind!=='actionAck')throw TypeError('Explicit workspace or full action acknowledgement fixture required.');
 const headers={};
 const response={set(name,value){headers[name]=value;return this;},get(name){const key=Object.keys(headers).find(key=>key.toLowerCase()===name.toLowerCase());return key?headers[key]:undefined;},type(value){headers['Content-Type']=value==='json'?'application/json':value;return this;},send(body){return {headers,body};}};
 return(kind==='workspace'?sendWorkspaceJSON:sendActionAckJSON)(response,value);
}
export function fulfillPublishedWorkspaceFixture(route,value,kind='workspace'){
 return route.fulfill(publishedWorkspaceFixtureResponse(value,kind));
}
