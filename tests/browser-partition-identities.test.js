import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {browserCaseIdentities,compareBrowserCaseIdentities} from '../problems/v4/browser-case-identities.js';

const clean={projectName:'Studio',status:'expected',expectedStatus:'passed',results:[{status:'passed'}]};
const spec=(id,title='same leaf',projectName='Studio')=>({...(id===undefined?{}:{id}),file:'nested\\case.spec.js',title,tests:[{...clean,projectName}]});
const report=specs=>({errors:[],suites:[{title:'case.spec.js',specs}],stats:{startTime:'2026-10-13T00:00:00Z',duration:10}});

test('identity census distinguishes full nested titles and projects, preferring stable IDs',()=>{
 const nested={errors:[],suites:[{title:'case.spec.js',suites:[{title:'group A',specs:[spec(undefined)]},{title:'group B',specs:[spec(undefined),spec(undefined,'same leaf','Immersive')]}]}]};
 const cases=browserCaseIdentities(nested,{manifest:true});assert.equal(new Set(cases.map(item=>item.id)).size,3);
 const changedTitle=browserCaseIdentities(report([spec('stable','renamed leaf')]));
 assert.deepEqual(compareBrowserCaseIdentities(browserCaseIdentities(report([spec('stable')])),changedTitle),{missingCaseIds:[],unexpectedCaseIds:[]});
 assert.notEqual(browserCaseIdentities(report([spec('stable')]))[0].id,browserCaseIdentities(report([spec('stable','same leaf','Immersive')]))[0].id);
 const slash=structuredClone(nested);slash.suites[0].suites[0].specs[0].file='nested/case.spec.js';assert.equal(browserCaseIdentities(slash)[0].id,cases[0].id);
});

test('same count cannot conceal omitted and unexpected identities; duplicate and malformed manifests fail',()=>{
 const wanted=browserCaseIdentities(report([spec('a'),spec('b')]),{manifest:true}),seen=browserCaseIdentities(report([spec('a'),spec('c')]));
 const diff=compareBrowserCaseIdentities(wanted,seen);assert.equal(diff.missingCaseIds.length,1);assert.equal(diff.unexpectedCaseIds.length,1);
 for(const bad of [null,{},report([]),report([spec('a'),spec('a')]),{...report([spec('a')]),errors:[{message:'discovery failed'}]},report([{...spec('a'),tests:[]}]),report([{...spec('a'),id:{}}]),report([{...spec('a'),tests:[{...clean,projectName:null}]}])])assert.throws(()=>browserCaseIdentities(bad,{manifest:true}));
});

test('optional manifest CLI enforces exact identities and actual clean passes without altering legacy mode',()=>{
 const dir=mkdtempSync(join(tmpdir(),'biolens-identity-test-'));
 try{
  const prefix=join(dir,'part'),manifest=join(dir,'manifest.json');
  const write=(path,value)=>writeFileSync(path,JSON.stringify(value));
  write(manifest,report([spec('a'),spec('b')]));
  const run=(withManifest=true)=>spawnSync(process.execPath,['problems/v4/summarize-browser-partitions.mjs',prefix,'1','2',...(withManifest?[manifest]:[])],{encoding:'utf8'});
  write(prefix+'1-report.json',report([spec('a','A'),spec('b','B')]));assert.equal(run().status,0);
  write(prefix+'1-report.json',report([spec('a','A'),spec('c','C')]));let result=run();assert.equal(result.status,1);let summary=JSON.parse(result.stdout);assert.equal(summary.uniqueCases,2);assert.equal(summary.missingCaseIds.length,1);assert.equal(summary.unexpectedCaseIds.length,1);assert.equal(run(false).status,0);
  write(prefix+'1-report.json',report([spec('a','A'),spec('a','B')]));assert.equal(run().status,1);
  for(const patch of [{expectedStatus:'failed',results:[{status:'failed'}]},{expectedStatus:'skipped',results:[{status:'skipped'}]},{results:[{status:'failed'},{status:'passed'}]}]){
   const candidate=report([spec('a','A'),spec('b','B')]);Object.assign(candidate.suites[0].specs[0].tests[0],patch);write(prefix+'1-report.json',candidate);result=run();assert.equal(result.status,1);summary=JSON.parse(result.stdout);assert.equal(summary.passed,1);assert.equal(summary.notPassed.length,1);
  }
  write(manifest,{suites:'broken'});assert.notEqual(run().status,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
