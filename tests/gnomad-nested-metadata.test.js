import test from 'node:test';
import assert from 'node:assert/strict';
import {parseGnomadNestedMetadataRow} from '../problems/v4/ancestry-mixture/parse-gnomad-nested-metadata.mjs';
const headers=['s','hgdp_tgp_meta','relatedness_inference','high_quality'];
const row=(meta,relatedness,quality='true',sample='HGDP-fixture')=>[sample,JSON.stringify(meta),JSON.stringify(relatedness),quality];
test('observed first-row synthetic truth sample remains unresolved quality/population and is not relabeled',()=>{
  const parsed=parseGnomadNestedMetadataRow(headers,row({project:'synthetic_diploid_truth_sample',population:null,genetic_region:null,hgdp_technical_meta:null},{related_samples:[],related:false},'NA','CHMI_CHMI3_WGS2'));
  assert.equal(parsed.project,'synthetic_diploid_truth_sample');assert.equal(parsed.highQuality,null);assert.equal(parsed.population,null);assert.equal(parsed.related,false);assert.deepEqual(parsed.relatedSamples,[]);assert.equal(parsed.technicalMetadata,null);
});
test('exact nested source fields preserve IDs and metadata without inventing canonical aliases or independent status',()=>{
  const meta={project:'HGDP',population:'Pima',genetic_region:'AMR',hgdp_technical_meta:{source:'synthetic-test-only'}};
  const relatedness={related:false,related_samples:[{s:'fixture-relative',kin:0.08,ibd0:0.5,ibd1:0.5,ibd2:0}]};
  const parsed=parseGnomadNestedMetadataRow(headers,row(meta,relatedness,'true','LP-fixture'));
  assert.equal(parsed.sourceSampleId,'LP-fixture');assert.equal(parsed.population,'Pima');assert.equal(parsed.geneticRegion,'AMR');assert.equal(parsed.highQuality,true);assert.equal(parsed.related,false);assert.deepEqual(parsed.relatedSamples,relatedness.related_samples);assert.deepEqual(parsed.technicalMetadata,meta.hgdp_technical_meta);assert.equal('canonicalDonorId'in parsed,false);assert.equal('independent'in parsed,false);
});
test('strict nested types and boolean tokens cannot silently coerce missing or invalid values',()=>{
  assert.equal(parseGnomadNestedMetadataRow(headers,row(null,null,'false')).highQuality,false);
  for(const quality of ['True','1','unknown',''])assert.throws(()=>parseGnomadNestedMetadataRow(headers,row({},null,quality)),/high_quality/);
  assert.throws(()=>parseGnomadNestedMetadataRow(headers,row({project:123},null)),/project/);
  assert.throws(()=>parseGnomadNestedMetadataRow(headers,row({}, {related:'false'})),/JSON boolean/);
  assert.throws(()=>parseGnomadNestedMetadataRow(headers,row({}, {related_samples:{}})),/JSON array/);
  assert.throws(()=>parseGnomadNestedMetadataRow(headers,['sample','{','{}','true']),/valid JSON/);
  assert.throws(()=>parseGnomadNestedMetadataRow(headers,row([],null)),/JSON object/);
});
test('exact columns required; genotype schemas, duplicates and row-width errors rejected',()=>{
  assert.throws(()=>parseGnomadNestedMetadataRow(['s','project'],['id','HGDP']),/Missing observed/);
  assert.throws(()=>parseGnomadNestedMetadataRow([...headers,'GT'],[...row({},null),'0\/1']),/outside metadata scope/);
  assert.throws(()=>parseGnomadNestedMetadataRow([...headers,'s'],[...row({},null),'other']),/Duplicate/);
  assert.throws(()=>parseGnomadNestedMetadataRow(headers,['id']),/width/);
});
