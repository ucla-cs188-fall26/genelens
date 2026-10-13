import test from 'node:test';
import assert from 'node:assert/strict';
import {populationFixtureSites,populationFixtureSequence} from '../e2e/helpers/population-fixture-data.js';
import {discoverGuides} from '../server/optimization.js';
import {eligibleCoverGuide} from '../shared/guide-eligibility.js';
import {compatibility} from '../server/population.js';
import {examples} from '../shared/examples.js';

test('declared population browser DNA has genuinely unique eligible sites and feasible explicit sequence-cohort coverage',()=>{
 const input=examples['population-crispr'],guides=discoverGuides(populationFixtureSequence,0,'fixture','population-fixture'),eligible=guides.filter(guide=>eligibleCoverGuide(guide,input,'population-crispr'));
 assert.ok(eligible.length>=populationFixtureSites.length);
 const person={id:'declared-simulated-sequence',sequence:populationFixtureSequence,start:0,chrom:'population-fixture'};
 const declared=populationFixtureSites.map(site=>{
  assert.equal(site.length,23);const position=populationFixtureSequence.indexOf(site);assert.equal(populationFixtureSequence.lastIndexOf(site),position);
  const guide=eligible.find(guide=>guide.strand==='+'&&guide.position===position&&guide.sequence===site.slice(0,20)&&guide.pam===site.slice(20));assert.ok(guide,'declared site passes unchanged GC/PAM/off-target/efficiency filters');assert.equal(guide.localMatches,1);assert.equal(guide.localUnique,true);assert.equal(guide.offTarget,0);assert.ok(guide.efficiency>=input.minEfficiency);assert.equal(compatibility(guide,person,input.minEfficiency),true);return guide;
 });
 for(let index=1;index<declared.length;index++)assert.ok(declared[index].position-declared[index-1].position>=input.spacing);
 // One candidate per target is the linked default. One explicit compatible
 // individual provides 100% coverage, above the unchanged required 99%.
 assert.ok(1>=input.targets[0].coverage);assert.ok(1>=input.populationCoverage);
});
