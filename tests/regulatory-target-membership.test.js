import test from 'node:test';import assert from 'node:assert/strict';
import {editRegulatoryTargetMembership as edit} from '../shared/regulatory-target-membership.js';
import {optimize} from '../server/optimization.js';
const raw=' {"nodes":[{"id":"A","initial":0,"threshold":1,"cost":7,"unknown":900719925474099312345},{"id":"B","initial":0,"threshold":1}],"edges":[],"steps":1,"target":{"B":0},"same":1,"same":2} ';
test('add and remove exactly one original requirement, retaining unknown bytes and explicit zero',()=>{
 const added=edit(raw,{nodeIndex:0,value:'1'});assert.equal(added.ok,true,added.error);assert.equal(added.text,raw.replace('"target":{"B":0}','"target":{"B":0,"A":1}'));
 const removed=edit(added.text,{nodeIndex:0,remove:true});assert.equal(removed.ok,true,removed.error);assert.equal(removed.text,raw);
 const zero=edit(raw.replace('"target":{"B":0}','"target":{}'),{nodeIndex:0,value:'0'});assert.equal(JSON.parse(zero.text).target.A,0);
 for(const suffix of ['',',"target":null',',"target":{}']){const input='{"nodes":[{"id":"A"}]'+suffix+'}';const result=edit(input,{nodeIndex:0,value:'0'});assert.equal(result.ok,true,result.error);assert.deepEqual(JSON.parse(result.text).target,{A:0});assert.equal(edit(input,{nodeIndex:0,remove:true}).text,input);}
});
test('existing requirements are not silently overwritten or coerced',()=>{
 for(const value of ['0','1']){const result=edit(raw,{nodeIndex:1,value});assert.equal(result.ok,false);assert.equal(result.text,raw);}
 for(const value of ['', ' ', '-', '2','0.5','01',null,0]){const result=edit(raw,{nodeIndex:0,value});assert.equal(result.ok,false);assert.equal(result.text,raw);}
 for(const target of ['[]','"A"','0','false']){const input=raw.replace('{"B":0}',target);assert.equal(edit(input,{nodeIndex:0,value:'1'}).ok,false);assert.equal(edit(input,{nodeIndex:0,remove:true}).ok,false);}
});
test('ambiguous source paths, identities and duplicate selected target keys remain unchanged',()=>{
 for(const input of [raw.replace('"nodes":','"nodes":[],"nodes":'),raw.replace('"id":"A"','"id":"A","id":"C"'),raw.replace('"id":"B"','"id":"A"'),raw.replace('"target":','"target":{},"target":'),raw.replace('"B":0','"B":0,"B":1')]){
  const nodeIndex=input.includes('"B":0,"B":1')?1:0;
  for(const remove of [false,true]){const result=edit(input,{nodeIndex,value:'1',remove});assert.equal(result.ok,false,input);assert.equal(result.text,input);}
 }
 for(const nodeIndex of [-1,.5,2])assert.equal(edit(raw,{nodeIndex,value:'1'}).ok,false);
});
test('reserved node identity stays an own data property; removing last target leaves an empty object',()=>{
 const input='{"nodes":[{"id":"__proto__"}],"target":null}';const result=edit(input,{nodeIndex:0,value:'0'});assert.equal(result.ok,true,result.error);assert.equal(Object.hasOwn(JSON.parse(result.text).target,'__proto__'),true);assert.equal(JSON.parse(result.text).target.__proto__,0);
 const removed=edit(result.text,{nodeIndex:0,remove:true});assert.deepEqual(JSON.parse(removed.text).target,{});assert.equal(JSON.parse(removed.text).nodes[0].id,'__proto__');
});
test('real original threshold solver applies only deliberately supplied final requirements',async()=>{
 const base='{"nodes":[{"id":"A","initial":0,"threshold":1,"cost":7}],"edges":[],"steps":1,"target":{}}';
 const natural=await optimize('regulatory',JSON.parse(base));assert.equal(natural.feasible,true);assert.equal(natural.objective,0);assert.equal(natural.trajectory.at(-1).A,0);
 const added=edit(base,{nodeIndex:0,value:'1'}),required=await optimize('regulatory',JSON.parse(added.text));assert.equal(required.feasible,true);assert.equal(required.objective,7);assert.equal(required.trajectory.at(-1).A,1);assert.deepEqual(required.interventions,[{step:1,node:'A',value:1}]);
 const removed=edit(added.text,{nodeIndex:0,remove:true}),free=await optimize('regulatory',JSON.parse(removed.text));assert.equal(free.feasible,true);assert.equal(free.objective,0);
 const zero=await optimize('regulatory',JSON.parse(edit(base,{nodeIndex:0,value:'0'}).text));assert.equal(zero.feasible,true);assert.equal(zero.objective,0);assert.equal(zero.trajectory.at(-1).A,0);
 const forbidden=JSON.parse(added.text);forbidden.nodes[0].intervenable=false;assert.equal((await optimize('regulatory',forbidden)).feasible,false);
});
