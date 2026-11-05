import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {loadWiggleTable} from '../server/local-wiggle.js';

const sql=`CREATE TABLE \`consT\` (
  \`bin\` smallint(5) unsigned NOT NULL,
  \`chrom\` varchar(255) NOT NULL,
  \`chromStart\` int(10) unsigned NOT NULL,
  \`chromEnd\` int(10) unsigned NOT NULL,
  \`name\` varchar(255) NOT NULL,
  \`span\` int(10) unsigned NOT NULL,
  \`count\` int(10) unsigned NOT NULL,
  \`offset\` int(10) unsigned NOT NULL,
  \`file\` varchar(255) NOT NULL,
  \`lowerLimit\` double NOT NULL,
  \`dataRange\` double NOT NULL,
  \`validCount\` int(10) unsigned NOT NULL,
  \`sumData\` double NOT NULL,
  \`sumSquares\` double NOT NULL,
  KEY \`chrom\` (\`chrom\`(14),\`bin\`)
);`;
// Two adjacent 4-base blocks on chrT (one no-data byte) and one block on chrU.
const wib=Buffer.from([0,3,127,128, 8,64,1,2, 10,20,30,40]);
const rows=[[585,'chrT',100,104,'chrT.0',1,4,0,'/gbdb/x.wib',0,1,3,0,0],[585,'chrT',104,108,'chrT.1',1,4,4,'/gbdb/x.wib',0.001,0.5,4,0,0],[585,'chrU',0,4,'chrU.0',1,4,8,'/gbdb/x.wib',0,1,4,0,0]];
const meta={trackType:'wig 0 1',dataTime:'2015-05-08T10:01:00',dataTimeStamp:1431104460,wibUrl:'https://hgdownload.example/gbdb/x.wib',wibSize:wib.length,wibEtag:'"v1"'};
const value=(lower,range,byte)=>Number(Math.fround(lower+range*(byte/127)).toPrecision(6));

async function tableDir(){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-wiggle-')),table=path.join(dir,'annotations','hg38');await fs.mkdir(table,{recursive:true});
 await fs.writeFile(path.join(table,'consT.sql'),sql);await fs.writeFile(path.join(table,'consT.json'),JSON.stringify(meta));
 await fs.writeFile(path.join(table,'consT.txt.gz'),zlib.gzipSync(rows.map(row=>row.join('\t')).join('\n')+'\n'));
 return dir;
}
// A range-serving stand-in for UCSC's download server.
function rangeServer(file=wib,{etag='"v1"',size=file.length}={}){
 const ranges=[];
 return {ranges,fetch:async(url,init)=>{
  const [,first,last]=init.headers.Range.match(/^bytes=(\d+)-(\d+)$/).map(Number);ranges.push([first,last]);
  return new Response(file.subarray(first,last+1),{status:206,headers:{'content-range':`bytes ${first}-${last}/${size}`,etag}});
 }};
}

test('wig index reads values by range: UCSC block order, clipping, no-data bytes and truncation',async()=>{
 const dir=await tableDir();
 try{
  const server=rangeServer(),table=await loadWiggleTable(path.join(dir,'annotations'),'hg38','consT',{fetch:server.fetch});assert.equal(table.rowCount,3);
  const all=await table.query({chrom:'chrT',start:101,end:107});
  // Blocks come newest-first (UCSC builds the list head-first); bases ascend inside a block.
  assert.deepEqual(all.consT.map(row=>[row.start,row.end]),[[104,105],[105,106],[106,107],[101,102],[102,103]],'byte 128 at 103 is no data; 100 and 107 are outside');
  assert.deepEqual(all.consT.slice(0,3).map(row=>row.value),[value(0.001,0.5,8),value(0.001,0.5,64),value(0.001,0.5,1)]);
  assert.deepEqual(all.consT.slice(3).map(row=>row.value),[0.023622,1]);
  assert.equal(all.itemsReturned,5);assert.equal('maxItemsLimit' in all,false);assert.equal(all.trackType,'wig 0 1');assert.equal(all.consT[0].chrom,'chrT');
  assert.deepEqual(server.ranges,[[0,7]],'adjacent blocks share one range request');
  const truncated=await table.query({chrom:'chrT',start:100,end:108,maxItemsOutput:4});
  assert.deepEqual(truncated.consT.map(row=>row.start),[104,100,101,102],'limit counted in read order, cut inside the second block');
  assert.equal(truncated.maxItemsLimit,true);assert.equal(truncated.itemsReturned,4);assert.equal('dataDownloadUrl' in truncated,false);
  assert.equal(server.ranges.length,1,'blocks are cached');
  const exact=await table.query({chrom:'chrU',start:0,end:4,maxItemsOutput:4});assert.equal('maxItemsLimit' in exact,false,'exactly the limit is not truncation');
  const empty=await table.query({chrom:'chrX',start:0,end:10});assert.deepEqual(empty.consT,[]);assert.equal('itemsReturned' in empty,false);
 }finally{await fs.rm(dir,{recursive:true});}
});

test('a changed or resized wib file is refused, never misread',async()=>{
 const dir=await tableDir();
 try{
  for(const options of [{size:wib.length+1},{etag:'"v2"'}]){
   const table=await loadWiggleTable(path.join(dir,'annotations'),'hg38','consT',{fetch:rangeServer(wib,options).fetch});
   await assert.rejects(table.query({chrom:'chrT',start:100,end:108}),/wib/);
  }
 }finally{await fs.rm(dir,{recursive:true});}
});

test('ucsc() answers from the API while a wig index loads and when its file cannot be read',async()=>{
 const dir=await tableDir(),priorData=process.env.BIOLENS_DATA,priorFetch=globalThis.fetch,requested=[];
 process.env.BIOLENS_DATA=dir;
 globalThis.fetch=async url=>{requested.push(String(url));if(String(url).startsWith('https://hgdownload.example/'))return new Response('gone',{status:404});return new Response(JSON.stringify({track:'consT',consT:[{chrom:'chrT',start:100,end:101,value:0.5}]}),{status:200,headers:{'content-type':'application/json'}});};
 try{
  const {ucsc,warmLocalAnnotations}=await import('../server/genome.js?local-wiggle');
  const params={genome:'hg38',track:'consT',chrom:'chrT',start:100,end:108};
  const first=await ucsc('getData/track',params);assert.equal(first.consT[0].value,0.5,'index still loading: API answers instead of waiting');
  warmLocalAnnotations();await new Promise(resolve=>setTimeout(resolve,200));
  const fallback=await ucsc('getData/track',{...params,start:101});
  assert.equal(fallback.consT[0].value,0.5);assert.ok(requested.some(url=>url.startsWith('https://hgdownload.example/')),'the loaded index tried the remote file first');
  assert.ok(requested.filter(url=>url.startsWith('https://api.genome.ucsc.edu/')).length>=2);
 }finally{globalThis.fetch=priorFetch;if(priorData===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=priorData;await fs.rm(dir,{recursive:true});}
});
