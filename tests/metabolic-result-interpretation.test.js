import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tools} from '../shared/examples.js';
const source=await readFile(new URL('../server/optimization.js',import.meta.url),'utf8');
const {parse}=createRequire(import.meta.url)('@babel/parser'),body=parse(source,{sourceType:'module'}).program.body;
const definitions=['metabolic'].map(name=>body.find(node=>node.type==='FunctionDeclaration'&&node.id.name===name));
const helpers=['list','number'].map(name=>body.find(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name===name)));
// Actual model construction/reporting; recorded solve is explicitly not an LP proof.
class RecordedModel{
 static instances=[];
 constructor(maximize){this.maximize=maximize;this.variables=[];RecordedModel.instances.push(this);}
 variable(...args){this.variables.push(args);return 'v'+this.variables.length;}
 row(){}
 async solve(){return {status:'SIMULATED reporting fixture',feasible:true,values:{v1:2,v2:-3}};}
}
const metabolic=Function('Model',[...helpers,...definitions].map(node=>source.slice(node.start,node.end)).join('\n')+';return metabolic;')(RecordedModel);
test('actual metabolic assumptions describe product override and supplied nonproduct objectives',async()=>{
 const input={metabolites:['A'],product:'product',reactions:[{id:'product',objective:99,lower:0,upper:4},{id:'other',objective:-2,lower:-5,upper:5}]};
 const result=await metabolic(input),model=RecordedModel.instances.at(-1);
 assert.equal(model.maximize,true);assert.deepEqual(model.variables,[[1,0,4,false],[-2,-5,5,false]]);
 assert.deepEqual(result.fluxes,{product:2,other:-3});
 assert.match(result.assumptions,/maximize the weighted sum of reaction fluxes/);
 assert.match(result.assumptions,/product reaction uses coefficient 1; other reactions use their supplied objective coefficient \(default 0\)/);
 assert.match(tools.find(([kind])=>kind==='metabolic')[2],/weighted sum of reaction fluxes/,'The actual panel registry description must agree with these original objective coefficients.');
});
