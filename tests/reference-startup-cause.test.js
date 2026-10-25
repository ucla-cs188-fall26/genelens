import test from 'node:test';
import assert from 'node:assert/strict';
import {captureStartupReferenceProofs,assertReferenceBodyHistory} from '../e2e/helpers/reference-startup-cause.js';
const url='http://fixture/api/region?genome=hg38&chrom=chr1&purpose=transcript-flank&start=0&end=542';
function fixture(){
 const row={kind:'reference',url,bodyId:1,aborted:true,cancelled:true,delivery:{task:1,delivery:6,source:3,start:0,end:542,kind:'background'}};
 const rows=[
  {event:'delivery-start',task:1,delivery:6,source:3,kind:'background'},
  {event:'consumer-joined',task:1,source:3,consumer:7,ordinary:true},
  {event:'delivery-validated',task:1,delivery:2,source:3,kind:'foreground'},
  {event:'delivery-cleanup',task:1,delivery:2,source:3,status:'confirmed'},
  {event:'delivery-chosen',task:1,delivery:2,source:3,kind:'foreground',winner:true},
  {event:'delivery-retired',task:1,delivery:6,source:3,cause:'winner-selection',winner:false},
  {event:'task-admitted',task:1,source:3},
  {event:'consumer-settled',consumer:7,ordinary:true,status:'ready',start:0,end:20},
  {event:'delivery-cleanup',task:1,delivery:6,source:3,status:'confirmed'}
 ].map((value,index)=>({start:0,end:542,...value,index:index+1}));
 return {row,causes:{rows,overflow:false}};
}
test('exact proved startup retirement retains all history while current ordinary and selected bodies stay required',()=>{
 const {row,causes}=fixture(),ordinary={...row,bodyId:2,url:url.replace('start=0&end=542','start=2000&end=2020'),aborted:false,cancelled:false},selected={...ordinary,bodyId:3,url:ordinary.url+'&context=transcript-tool'};
 const records=[row,ordinary,selected],proofs=captureStartupReferenceProofs(records,causes);
 assert.equal(records.length,3);assert.equal(proofs.length,1);assertReferenceBodyHistory(records,proofs,causes);
 assert.throws(()=>assertReferenceBodyHistory([row,{...ordinary,aborted:true},selected],proofs,causes));
 assert.throws(()=>assertReferenceBodyHistory([{...row,cancelled:false},ordinary,selected],proofs,causes));
 assert.throws(()=>assertReferenceBodyHistory([row,{...row}],proofs,causes));
 assertReferenceBodyHistory([row,ordinary,{...selected,aborted:true}],proofs,causes,{selectedAbort:3});
});
test('missing causal phases, wrong task/source/body, unconfirmed cleanup, incomplete coverage and overflow refuse exceptions',()=>{
 for(let index=0;index<9;index++){
  const {row,causes}=fixture();causes.rows.splice(index,1);
  assert.throws(()=>captureStartupReferenceProofs([row],causes),'missing event '+index);
 }
 for(const mutate of [
  value=>{value.row.delivery=null;},
  value=>{value.row.delivery.delivery=99;},
  value=>{value.row.delivery.source=99;},
  value=>{value.row.url=value.row.url.replace('end=542','end=600');},
  value=>{value.row.url+='&context=transcript-tool';},
  value=>{value.causes.overflow=true;},
  value=>{value.causes.rows.find(row=>row.event==='consumer-settled').end=19;},
  value=>{value.causes.rows.find(row=>row.event==='task-admitted').task=99;},
  value=>{value.causes.rows.find(row=>row.event==='delivery-retired').cause='last-delivery-subscriber';},
  value=>{value.causes.rows.find(row=>row.event==='delivery-cleanup'&&row.delivery===6).status='unconfirmed';}
 ]){const value=fixture();mutate(value);assert.throws(()=>captureStartupReferenceProofs([value.row],value.causes));}
});
