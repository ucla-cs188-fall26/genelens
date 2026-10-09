import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {transcriptModel} from '../shared/automatic-analysis.js';
import {verifiedProteinIdentity} from '../shared/protein-context.js';
const source=await readFile(new URL('../shared/automatic-analysis.js',import.meta.url),'utf8');
const start=source.indexOf('export function transcriptModel('),end=source.indexOf('\nexport {transcriptContext',start);
const guard="  if(!Object.hasOwn(feature||{},'exonStarts')&&!Object.hasOwn(feature?.details||{},'exonStarts'))return null;";
const body=source.slice(start,end);assert.equal(body.split(guard).length,2);
const old=new Function('verifiedProteinIdentity',`const list=value=>Array.isArray(value)?value:String(value??'').split(',').filter(Boolean).map(Number);${body.replace(guard,'').replace('export function','function')};return transcriptModel;`)(verifiedProteinIdentity);
test('missing-exon fast rejection matches previous parser on ordinary imported data and property precedence',()=>{
 const gene={name:'g',exonStarts:'10,20,',exonEnds:'15,30,',cdsStart:11,cdsEnd:29,strand:'+',genome:'hg38',chrom:'chr1'};
 const embedded={schema:'biolens-transcript-model/1',id:'embedded',exons:[]};
 const nonEnumerable=Object.defineProperty({...gene},'exonStarts',{value:gene.exonStarts,enumerable:false});
 const cases=[undefined,null,{},4,'text',{start:1,end:2,value:4},gene,{...gene,details:{exonStarts:undefined}},{...gene,details:{exonStarts:null}},{...gene,details:{exonStarts:[]}},{...gene,details:{exonStarts:'12,',exonEnds:'14,'}},
  {details:gene},{...gene,exonEnds:[]},{...gene,cdsStart:undefined},{...gene,cdsStart:null},{...gene,cdsStartStat:'incmpl'},
  Object.create(gene),nonEnumerable,{...gene,details:Object.create({exonStarts:'100,'})},embedded,{details:{transcriptModel:embedded}},
  ...Array.from({length:50},(_,i)=>({start:i,end:i+4,details:{value:i,sourceVersion:'v1'}}))];
 for(const value of cases){assert.deepEqual(transcriptModel(value),old(value));}
 assert.equal(transcriptModel(embedded),embedded);assert.equal(transcriptModel({details:{transcriptModel:embedded}}),embedded);
});
