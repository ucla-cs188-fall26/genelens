import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {createRequire} from 'node:module';
const source=await readFile(new URL('../server/optimization.js',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),body=parse(source,{sourceType:'module'}).program.body;
const functions=['sequencing','selected','ids'].map(name=>{const node=body.find(node=>node.type==='FunctionDeclaration'&&node.id.name===name);assert.ok(node);return source.slice(node.start,node.end);}),variables=['list','number'].map(name=>{const node=body.find(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name===name));assert.ok(node);return source.slice(node.start,node.end);});
// This is an explicit SIMULATED result-reporting fixture, not LP correctness proof.
// Actual original sequencing, identity, number and selected functions execute;
// only solve() returns one recorded selection so duplicate reporting is isolated.
class RecordedSelectionModel{static instances=[];constructor(){this.vars=[];this.rows=[];RecordedSelectionModel.instances.push(this);}variable(){const name='v'+this.vars.length;this.vars.push(name);return name;}row(terms,op,rhs){this.rows.push({terms,op,rhs});}async solve(){return {status:'SIMULATED reporting fixture',feasible:true,values:{v0:1}};}}
const sequencing=Function('Model',variables.join('\n')+'\n'+functions.join('\n')+';return sequencing;')(RecordedSelectionModel);
function input(variant='v'){return {individuals:[{id:'p',cost:1,variants:{[variant]:0.5}}],depths:[{depth:1,costMultiplier:1}],qualityScale:1,requiredCoverage:{[variant]:0.3},targets:[{id:variant,coverage:0.2}]};}
for(const variant of ['v','__proto__'])test('actual sequencing report retains strongest duplicate requirement for '+variant,async()=>{const data=input(variant),result=await sequencing(data),model=RecordedSelectionModel.instances.at(-1);assert.deepEqual(model.rows.filter(row=>row.op==='>='&&[0.3,0.2].includes(row.rhs)).map(row=>row.rhs),[0.3,0.2],'Both original independent constraints must remain.');assert.equal(Object.hasOwn(result.coverage,variant),true);assert.equal(result.coverage[variant].required,0.3,'The effective requirement cannot be overwritten by a weaker later assertion.');assert.ok(Math.abs(result.coverage[variant].actual-0.5*(1-Math.exp(-1)))<1e-12);});
test('nonduplicate coverage reporting remains original and requirement order cannot change strongest duplicate bound',async()=>{const one=input();delete one.targets;assert.equal((await sequencing(one)).coverage.v.required,0.3);const reversed=input();reversed.requiredCoverage.v=0.2;reversed.targets[0].coverage=0.3;assert.equal((await sequencing(reversed)).coverage.v.required,0.3);});
test('actual sequencing interpretation includes the supplied relatedness boundary',async()=>{
 const data={individuals:[{id:'a',cost:1},{id:'b',cost:1}],depths:[{depth:1}],maxRelatedness:0.7,relatedness:[['a','b',0.7]]};
 const result=await sequencing(data),atBoundary=RecordedSelectionModel.instances.at(-1);
 assert.equal(atBoundary.rows.filter(row=>row.op==='<='&&row.rhs===1&&row.terms.length===2).length,1,'Equality retains the original pair exclusion.');
 data.relatedness[0][2]=0.699;
 await sequencing(data);const below=RecordedSelectionModel.instances.at(-1);
 assert.equal(below.rows.filter(row=>row.op==='<='&&row.rhs===1&&row.terms.length===2).length,0,'The original below-threshold model remains unchanged.');
 assert.match(result.assumptions,/Related pairs at or above the threshold cannot both be chosen\./,'The visible native interpretation must explain the actual equality boundary.');
});
