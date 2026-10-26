// Minimal Express JSON response boundary for original semantic-body fixtures.
// Keep exact serialized bytes as well as their parsed body; do not special-case
// the producer or bypass its actual settings/header/stringification path.
export function serializedWorkspaceResponse(response){
 const headers=new Map();
 return Object.assign(response,{headers,app:{get(){return undefined;}},set(name,value){headers.set(name.toLowerCase(),String(value));return this;},get(name){return headers.get(name.toLowerCase());},type(){headers.set('content-type','application/json');return this;},send(text){this.wireBody=text;this.body=JSON.parse(text);return this;}});
}
