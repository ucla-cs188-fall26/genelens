import {test} from 'node:test';
import assert from 'node:assert/strict';
import {optimize,translate,discoverGuides,motifs,ancestry} from '../server/optimization.js';
import {Worker} from 'node:worker_threads';
import {examples} from '../shared/examples.js';
for(const [kind,input]of Object.entries(examples))test(kind==='ancestry-classifier'?'ancestry-classifier actual worker rejects unprepared placeholder as UNKNOWN with visible method':kind+' produces a solution with visible method and assumptions',async()=>{
 if(kind==='ancestry-classifier'){
  const worker=new Worker(new URL('../server/solver-worker.js',import.meta.url));
  try{const result=await new Promise((resolve,reject)=>{worker.once('error',reject);worker.once('message',message=>message.error?reject(Error(message.error)):resolve(message.result));worker.postMessage({kind,input});});assert.equal(result.status,'completed');assert.equal(result.classification,'UNKNOWN');assert.match(result.solver,/PCA.*SVC/);assert.match(result.assumptions,/not ethnicity.*admixture percentages/);assert.match(result.reason,/Model identity/);assert.ok(result.model.artifactSha256);}
  finally{await worker.terminate();}
  return;
 }
 const r=await optimize(kind,input);assert.ok(r.status);assert.ok(r.assumptions||kind==='motif');assert.notEqual(r.feasible,false);if(r.model)assert.equal(r.optimal,true);
});
test('minimal guide set enforces coverage, guide budget and spacing',async()=>{const r=await optimize('minimal-guides',examples['minimal-guides']);assert.equal(r.selected.length,6);assert.ok(Object.values(r.coverage).every(c=>c.actual>=c.required));const infeasible=await optimize('minimal-guides',{...examples['minimal-guides'],maxGuides:5});assert.equal(infeasible.status,'Infeasible');assert.equal(infeasible.feasible,false);assert.equal(infeasible.selected.length,0);});
test('CRISPR rejects high risk and adds pair incompatibility and shared off-target constraints',async()=>{const cs=[{id:'a',targets:['g'],position:0,chrom:'c',gc:.5,efficiency:1,offTarget:0,offTargets:['site']},{id:'b',targets:['g'],position:200,chrom:'c',gc:.5,efficiency:1,offTarget:0,offTargets:['site']},{id:'risk',targets:['g'],gc:.5,efficiency:1,offTarget:1}];const r=await optimize('multiplex-crispr',{targets:['g'],candidates:cs,maxGuides:10,spacing:100});assert.equal(r.selected.length,1);assert.equal(r.excluded,1);const infeasible=await optimize('minimal-guides',{targets:[{id:'g',coverage:2}],candidates:cs,spacing:300});assert.equal(infeasible.feasible,false);});
test('10,000 guide / 500 gene set-cover model uses HiGHS and meets every target',async()=>{const candidates=Array.from({length:10000},(_,i)=>({id:'g'+i,targets:['target-'+Math.floor(i/20)],gc:.5,offTarget:0,efficiency:.8,chrom:'c',position:i*120}));const r=await optimize('minimal-guides',{targets:Array.from({length:500},(_,i)=>({id:'target-'+i,coverage:2})),candidates,maxGuides:1000});assert.equal(r.status,'Optimal');assert.equal(r.selected.length,1000);assert.ok(Object.values(r.coverage).every(c=>c.actual===2));});
test('NGG guide discovery finds both strand candidates and local repeat risk',()=>{const guides=discoverGuides('ACGTCAGTCAGTACGTCAGTAGG',100,'gene','chr1');assert.ok(guides.some(g=>g.sequence==='ACGTCAGTCAGTACGTCAGT'&&g.position===100&&g.pam==='AGG'));assert.ok(guides.every(g=>g.sequence.length===20));});
test('primer cost and incompatible pools are constrained',async()=>{const r=await optimize('primer',examples.primer);assert.equal(r.selected.length,2);assert.equal(r.objective,4);const p=await optimize('multiplex-pcr',{...examples['multiplex-pcr'],pools:1,conflicts:[['pair-A','pair-B']]});assert.equal(p.feasible,false);});
test('codon DP preserves translation, avoids cross-boundary motifs and enforces GC',async()=>{const r=await optimize('codon',examples.codon);assert.equal(translate(r.sequence),examples.codon.protein);assert.ok(r.gc>=.4&&r.gc<=.7);assert.ok(!r.sequence.includes('GAATTC'));const infeasible=await optimize('codon',{protein:'M',avoidMotifs:['ATG']});assert.equal(infeasible.feasible,false);});
test('assembly explains every read and minimum correction phasing agrees with reads',async()=>{const a=await optimize('assembly',examples.assembly);assert.ok(examples.assembly.reads.every(r=>a.sequence.includes(r)));assert.equal(a.sequence.length,17);const h=await optimize('haplotype',examples.haplotype);assert.equal(h.objective,0);examples.haplotype.reads.forEach((r,i)=>assert.ok([...r].every((a,j)=>a==='-'||a===h.haplotypes[h.assignment[i]][j])));});
test('linked breeding uses generations and reproducible search',async()=>{const a=await optimize('breeding',examples.breeding),b=await optimize('breeding',examples.breeding);assert.deepEqual(a,b);assert.equal(a.route.at(-1).offspring.join(''),'111111111111');assert.ok(a.probability>0&&a.generations<=3);assert.equal(a.optimal,false);});
test('flux balance and phenotype knockout satisfy biological input constraints',async()=>{const m=await optimize('metabolic',examples.metabolic);assert.equal(m.fluxes.product,10);assert.equal(m.fluxes.uptake,m.fluxes.convert);const k=await optimize('knockout',examples.knockout);assert.equal(k.selected.length,1);assert.ok(k.selected.includes('B')||k.selected.includes('C'));assert.ok(!k.selected.includes('D'));});
test('200-individual sequencing design stays within budget and selects only one depth per person',async()=>{const r=await optimize('sequencing',{...examples.sequencing,individuals:Array.from({length:200},(_,i)=>({id:'i'+i,cost:100+i,variants:{rs1:.5,rs2:.8,rs3:.3}}))});assert.ok(r.totalCost<=10000+1e-6);assert.equal(new Set(r.selected.map(s=>s.id)).size,r.selected.length);});
test('variant panel distinguishes every sample pair',async()=>{const r=await optimize('variant-panel',examples['variant-panel']);assert.equal(r.selected.length,2);const ss=examples['variant-panel'].samples;for(let i=0;i<ss.length;i++)for(let j=i+1;j<ss.length;j++)assert.ok(r.selected.some(s=>s.genotypes[ss[i]]!==s.genotypes[ss[j]]));});
test('regulatory trajectory follows dynamics unless a clamp is applied',async()=>{const input=examples.regulatory,r=await optimize('regulatory',input);assert.equal(r.trajectory.at(-1).C,1);assert.equal(r.objective,1);for(let t=1;t<r.trajectory.length;t++)for(const n of input.nodes){const control=r.interventions.find(c=>c.step===t&&c.node===n.id),sum=input.edges.filter(e=>e.to===n.id).reduce((s,e)=>s+r.trajectory[t-1][e.from]*e.weight,0);assert.equal(r.trajectory[t][n.id],control?.value??(sum>=n.threshold?1:0));}});
test('motif scan overlaps and reverse-strand positions; ancestry requires comparable reference markers',()=>{const m=motifs({sequence:'AAAAATTTT',pattern:'AAA'});assert.equal(m.hits.filter(h=>h.strand==='+').length,3);assert.ok(m.hits.some(h=>h.strand==='-'&&h.start===5));const a=ancestry(examples.ancestry);assert.ok(Math.abs(a.scores.reduce((s,p)=>s+p.relativeLikelihood,0)-1)<1e-10);assert.ok(a.scores[0].relativeLikelihood>a.scores[1].relativeLikelihood);assert.throws(()=>ancestry({...examples.ancestry,populations:[{name:'bad',frequencies:{}}]}),/All populations/);});

test('CRISPR excludes explicit and locally repeated guides, while unknown genome-wide uniqueness is honest',async()=>{
  const base={targets:['gene'],gc:.5,efficiency:1,offTarget:0,pam:'AGG'};
  const candidates=[{...base,id:'good'},{...base,id:'explicit',unique:false},{...base,id:'repeat',localMatches:2},{...base,id:'local',localUnique:false}];
  const result=await optimize('crispr',{targets:['gene'],candidates,maxGuides:4});
  assert.deepEqual(result.selected.map(g=>g.id),['good']);assert.equal(result.excluded,3);
  assert.match(result.assumptions,/Unknown uniqueness is accepted/);
  const strict=await optimize('crispr',{targets:['gene'],candidates:[{...base,id:'known',genomeWideUnique:true},{...base,id:'unknown'}],requireGenomeWideUnique:true});
  assert.deepEqual(strict.selected.map(g=>g.id),['known']);
  const repeated=discoverGuides('ACGTCAGTCAGTACGTCAGTAGGACGTCAGTCAGTACGTCAGTAGG');
  assert.ok(repeated.some(g=>g.localMatches>1&&!g.localUnique));
  assert.ok(repeated.every(g=>g.genomeWideUniqueness==='unknown'));
});

test('multiplex PCR computes pool compatibility from primer sequences, ignoring spoofed Tm metadata',async()=>{
  const a='AAAAGGAAAAGGAAAAGGAA',b='AAGGAAGGAAGGAAGGAAGG';
  const input={targets:['A','B'],candidates:[{id:'A',forward:a,reverse:a,targets:['A'],tm:60},{id:'B',forward:b,reverse:b,targets:['B'],tm:60}],gcMin:0,tmMin:40,tmMax:80,tmTolerance:3,requireAll:true,pools:1};
  assert.equal((await optimize('multiplex-pcr',input)).feasible,false);
  const result=await optimize('multiplex-pcr',{...input,pools:2});
  assert.equal(result.feasible,true);assert.equal(new Set(result.selected.map(p=>p.pool)).size,2);
});

test('sequencing enforces sample bounds and requested expected variant coverage',async()=>{
  const input={individuals:[{id:'a',cost:1,variants:{x:1}},{id:'b',cost:1,variants:{x:1}}],depths:[{depth:10}],budget:100};
  assert.equal((await optimize('sequencing',{...input,maxSamples:1})).selected.length,1);
  const covered=await optimize('sequencing',{...input,minSamples:2,requiredCoverage:{x:1.2}});
  assert.equal(covered.sampleCount,2);assert.ok(covered.coverage.x.actual>=1.2);
  assert.equal((await optimize('sequencing',{...input,maxSamples:1,requiredCoverage:[{variant:'x',minCoverage:1.2}]})).feasible,false);
  assert.equal((await optimize('sequencing',{...input,targets:[{id:'absent',coverage:.1}]})).feasible,false);
  await assert.rejects(()=>optimize('sequencing',{...input,minSamples:2,maxSamples:1}),/Sample limits/);
});

test('breeding caps the complete route cross count and recognizes already achieved founders',async()=>{
  const blocked=await optimize('breeding',{...examples.breeding,maxCrosses:0});assert.equal(blocked.feasible,false);
  const limited=await optimize('breeding',{...examples.breeding,maxCrosses:2});
  if(limited.feasible)assert.ok(limited.route.length<=2);
  const founder=await optimize('breeding',{parents:[{id:'done',haplotypes:['11','11']}],target:'11',maxCrosses:0});
  assert.equal(founder.feasible,true);assert.deepEqual(founder.route,[]);assert.equal(founder.generations,0);
  await assert.rejects(()=>optimize('breeding',{...examples.breeding,maxCrosses:-1}),/maxCrosses/);
});

test('multiplex PCR maximizes distinct requested loci rather than the number of primer pairs',async()=>{
  const sequence='AAAAGGAAAAGGAAAAGGAA';
  const input={targets:['A','B','C'],candidates:[
    {id:'three-loci',forward:sequence,reverse:sequence,targets:['A','B','C','C','unrequested']},
    {id:'A',forward:sequence,reverse:sequence,targets:['A']},
    {id:'B',forward:sequence,reverse:sequence,targets:['B']},
  ],gcMin:0,tmMin:40,tmMax:80,pools:1};
  const result=await optimize('multiplex-pcr',input);
  assert.deepEqual(result.selected.map(p=>p.id),['three-loci']);
  assert.equal(result.objective,3);
});
