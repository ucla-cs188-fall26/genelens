import test from 'node:test';
import {serializedWorkspaceResponse} from './helpers/serialized-workspace-response.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {createImportContext} from '../shared/import-source-context.js';
import {prepareImportedTracks} from '../server/import-tracks.js';
import {installWorkspaceImportRoutes} from '../server/workspace-document-routes.js';
import {workspaceJSONShape} from '../server/workspace-json-publication.js';
import {workspaceSourceReservation} from '../src/owned-workspace-publication.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {verifyVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import reference from '../e2e/helpers/public-reference-HG00096.json' with {type:'json'};
const sites=(await readFile(new URL('../problems/v4/ancestry-reference/runtime-bundle/GRCH37.sites',import.meta.url),'utf8')).trim().split(/\r?\n/).map(line=>{const [chrom,pos,ref,alt]=line.split(':');return {chrom,pos:Number(pos),ref,alt};});
const contigs=Object.fromEntries([...new Set(sites.map(s=>s.chrom))].map(chrom=>[chrom,Math.max(...sites.filter(s=>s.chrom===chrom).map(s=>s.pos))+100]));
const text='##fileformat=VCFv4.3\n##reference=GRCh37\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t'+reference.sample+'\n'+sites.flatMap((s,i)=>reference.dosages[i]===0?[]:[[s.chrom,s.pos,'public-marker-'+i,s.ref,s.alt,100,'PASS','UNRECOGNIZED=retained','GT:ZZ',[['0/0','0/1','1/1'][reference.dosages[i]],'unknown-format'].join(':')].join('\t')]).join('\n');
const cost=value=>workspaceSourceReservation(workspaceJSONShape(JSON.stringify(value))).reservation;
async function fixture(storage){const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'hg19',chrom:'chr1',start:1000,sequence:'N'.repeat(100),source:'SIMULATED fixture baseline',tracks:[]}}),w={id:'A',owner:'u',members:['u'],roles:{u:'owner'},initial:state,state,revision:1,events:[{id:'seed',revision:1,type:'load',userId:'u',payload:{}}]},request={format:'vcf',text,name:'Public variant-only',revision:1,...(storage?{vcfStorage:storage}:{})};request.context=await createImportContext({workspaceId:w.id,revision:1,assembly:'hg19',contigs,format:'vcf',name:request.name,text,reference:{genome:'hg19',chrom:'chr1',start:1000,sequence:'N'.repeat(100)}});return {w,request};}
test('public variant-only VCF keeps full lossless source but native imported head fits original capacity',async()=>{
 const {w,request}=await fixture(),prepared=await prepareImportedTracks({request,workspace:w,readContigs:async()=>Object.entries(contigs).map(([name,size])=>({name,size})),datasetId:'stable'});assert.equal(prepared.recordCount,5371);
 const routes=[],calls=[];installWorkspaceImportRoutes({post:(path,...handlers)=>routes.push({path,handlers})},{authorize(){},workspace:()=>w,save:async()=>calls.push('save'),data:v=>v,broadcast:()=>calls.push('broadcast'),chromosomes:async()=>Object.entries(contigs).map(([name,size])=>({name,size})),prepareImportedTracks});
 const res=serializedWorkspaceResponse({status(code){this.statusCode=code;return this;}});await routes.find(r=>r.path.endsWith('/import-tracks')).handlers.at(-1)({params:{id:'A'},headers:{'x-biolens-owned-source':'tracks-v1'},body:request,auth:{userId:'u',user:{name:'User'}}},res);
 const capacity=evidenceRuntimePolicy('desktop-wire-logical-v2-selected').evidence.capacity;assert.ok(cost(res.body).rowSlots<=capacity.rowSlots,'Original native ACK must fit unchanged row capacity');assert.ok(cost(w).rowSlots<=capacity.rowSlots,'Saved native head must remain readable');const track=w.state.tracks[0];assert.ok(track.vcfDataset,'Lossless existing compact representation required');assert.equal(track.vcfDataset.recordCount,5371);await verifyVcfSourceDataset(track.vcfDataset);assert.deepEqual(calls,['save','broadcast']);assert.equal(w.revision,2);
});
