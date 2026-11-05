import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {openBigFile,bigTrackEnvelope,printfG,BigFileChanged} from '../server/remote-big-file.js';

// Minimal bbi writer: header | autoSql | chromosome tree | data blocks | R-tree
// (a two-level tree when several blocks, so non-leaf nodes are walked too).
function bigFile({type,chroms,blocks,autoSql='',fieldCount=0,definedFieldCount=0,compress=true,gap=0}){
 const u32=v=>{const b=Buffer.alloc(4);b.writeUInt32LE(v);return b;},u16=v=>{const b=Buffer.alloc(2);b.writeUInt16LE(v);return b;},u64=v=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(v));return b;};
 const parts=[];let at=64;const put=buffer=>{const offset=at;parts.push(buffer);at+=buffer.length;return offset;};
 const asOffset=autoSql?put(Buffer.from(autoSql+'\0')):0;
 const keySize=Math.max(...chroms.map(([name])=>name.length));
 const chromTree=put(Buffer.concat([u32(0x78ca8c91),u32(chroms.length),u32(keySize),u32(8),u64(chroms.length),u64(0),Buffer.from([1,0]),u16(chroms.length),...chroms.flatMap(([name,size],id)=>[Buffer.concat([Buffer.from(name),Buffer.alloc(keySize-name.length)]),u32(id),u32(size)])]));
 if(gap)put(Buffer.alloc(gap));
 const dataOffset=at,written=blocks.map(block=>{const payload=compress?zlib.deflateSync(block.payload):block.payload;return {...block,offset:put(payload),size:payload.length};});
 if(gap)put(Buffer.alloc(gap));
 const leafItem=block=>Buffer.concat([u32(block.chromId),u32(block.start),u32(block.chromId),u32(block.end),u64(block.offset),u64(block.size)]);
 const indexOffset=at;let tree;
 if(written.length<2)tree=Buffer.concat([Buffer.from([1,0]),u16(written.length),...written.map(leafItem)]);
 else{
  const halves=[written.slice(0,Math.ceil(written.length/2)),written.slice(Math.ceil(written.length/2))],rootSize=4+2*24;
  let childAt=indexOffset+48+rootSize;const children=halves.map(half=>{const node=Buffer.concat([Buffer.from([1,0]),u16(half.length),...half.map(leafItem)]),offset=childAt;childAt+=node.length;return {node,offset,half};});
  tree=Buffer.concat([Buffer.from([0,0]),u16(2),...children.map(({offset,half})=>Buffer.concat([u32(half[0].chromId),u32(half[0].start),u32(half.at(-1).chromId),u32(half.at(-1).end),u64(offset)])),...children.map(child=>child.node)]);
 }
 put(Buffer.concat([u32(0x2468ace0),u32(256),u64(written.length),u32(0),u32(0),u32(0),u32(0),u64(indexOffset),u32(512),u32(0),tree]));
 const maxBlock=Math.max(...blocks.map(block=>block.payload.length));
 const header=Buffer.concat([u32(type==='bigWig'?0x888ffc26:0x8789f2eb),u16(4),u16(0),u64(chromTree),u64(dataOffset),u64(indexOffset),u16(fieldCount),u16(definedFieldCount),u64(asOffset),u64(0),u32(compress?maxBlock:0),u64(0)]);
 return Buffer.concat([header,...parts]);
}
function section({chromId,start,end,step=0,span=0,kind,items}){
 const body=[];
 for(const item of items){const b=Buffer.alloc(kind===1?12:kind===2?8:4);if(kind===1){b.writeUInt32LE(item[0]);b.writeUInt32LE(item[1],4);b.writeFloatLE(item[2],8);}else if(kind===2){b.writeUInt32LE(item[0]);b.writeFloatLE(item[1],4);}else b.writeFloatLE(item,0);body.push(b);}
 const head=Buffer.alloc(24);head.writeUInt32LE(chromId);head.writeUInt32LE(start,4);head.writeUInt32LE(end,8);head.writeUInt32LE(step,12);head.writeUInt32LE(span,16);head[20]=kind;head.writeUInt16LE(items.length,22);
 return {chromId,start,end,payload:Buffer.concat([head,...body])};
}
const bedBlock=(chromId,records)=>({chromId,start:Math.min(...records.map(r=>r[0])),end:Math.max(...records.map(r=>r[1])),payload:Buffer.concat(records.map(([s,e,rest])=>{const b=Buffer.alloc(12);b.writeUInt32LE(chromId);b.writeUInt32LE(s,4);b.writeUInt32LE(e,8);return Buffer.concat([b,Buffer.from(rest+'\0')]);}))});
// A range-serving stand-in for UCSC's download server.
function rangeServer(file,{etag='"v1"'}={}){
 const server={file,etag,ranges:[],fetch:async(url,init)=>{
  const [,first,last]=init.headers.Range.match(/^bytes=(\d+)-(\d+)$/).map(Number),end=Math.min(last,server.file.length-1);server.ranges.push([first,end]);
  return new Response(server.file.subarray(first,end+1),{status:206,headers:{'content-range':`bytes ${first}-${end}/${server.file.length}`,etag:server.etag}});
 }};
 return server;
}
const wigFile=(gap=0)=>bigFile({type:'bigWig',gap,chroms:[['chr1',1000],['chr2',500]],blocks:[
 section({chromId:0,start:10,end:40,kind:1,items:[[10,20,1.5],[20,25,0.2265625],[30,40,-2]]}),
 section({chromId:0,start:100,end:106,span:2,kind:2,items:[[100,7],[104,8]]}),
 section({chromId:0,start:200,end:206,step:3,span:2,kind:3,items:[1,2]}),
 section({chromId:1,start:0,end:5,kind:1,items:[[0,5,9]]}),
]});

test('C-style %g rounding: halfway cases go to even digits',()=>{
 assert.deepEqual([0.2265625,29.53125,-2.140625,0.2265626,1234565,1234575,2.5,0].map(printfG),[0.226562,29.5312,-2.14062,0.226563,1234560,1234580,2.5,0]);
});

test('bigWig: intervals from every section type, clipped, in file order, with API truncation',async()=>{
 const server=rangeServer(wigFile()),file=await openBigFile('https://hgdownload.example/x.bw',{fetch:server.fetch});
 assert.equal(file.type,'bigWig');assert.equal(file.chromSize('chr1'),1000);
 const all=await file.query({chrom:'chr1',start:15,end:203});
 assert.deepEqual(all.rows.map(row=>[row.start,row.end,row.value]),[[15,20,1.5],[20,25,0.226562],[30,40,-2],[100,102,7],[104,106,8],[200,202,1],[203,203,2]].filter(([s,e])=>s<e));
 assert.equal(all.truncated,false);assert.equal(all.chromSize,1000);
 const capped=await file.query({chrom:'chr1',start:0,end:1000,maxItemsOutput:3});
 assert.deepEqual(capped.rows.map(row=>row.start),[10,20,30]);assert.equal(capped.truncated,true,'reaching the limit is reported, as UCSC does for big files');
 assert.equal((await file.query({chrom:'chr1',start:0,end:1000,maxItemsOutput:7})).truncated,true,'exactly the limit still counts');
 assert.deepEqual((await file.query({chrom:'chr2',start:1,end:3})).rows,[{chrom:'chr2',start:1,end:3,value:9}]);
 assert.equal(await file.query({chrom:'chrX',start:0,end:10}),null);
 const envelope=await bigTrackEnvelope(file,{bigDataUrl:'/gbdb/x.bw',header:{trackType:'bigWig'}},{genome:'hg38',track:'sig',chrom:'chr1',start:100,end:104,maxItemsOutput:5000});
 assert.deepEqual(Object.keys(envelope),['downloadTime','downloadTimeStamp','genome','trackType','track','chrom','chromSize','bigDataUrl','start','end','sig','itemsReturned']);
 assert.deepEqual(envelope.sig,[{chrom:'chr1',start:100,end:102,value:7}]);
});

test('bigWig file changes after opening are refused, never misread',async()=>{
 // The gap puts the data blocks on a page that opening the file did not fetch.
 const server=rangeServer(wigFile(1<<17)),file=await openBigFile('https://hgdownload.example/x.bw',{fetch:server.fetch});
 server.file=Buffer.concat([server.file,Buffer.alloc(1)]);
 await assert.rejects(file.query({chrom:'chr1',start:0,end:1000}),BigFileChanged);
});

test('bigBed: autoSql-typed fields, itemRgb text, edge insertions and padding like UCSC',async()=>{
 const autoSql=`table demo
"demo bed 9 + 2"
   (
   string chrom;       "Chromosome"
   uint   chromStart;  "Start"
   uint   chromEnd;    "End"
   string name;        "Name; with (punctuation)"
   uint score;         "Score"
   char[1] strand;     "Strand"
   uint thickStart;    "Thick start"
   uint thickEnd;      "Thick end"
   uint reserved;      "Item RGB"

# a comment with a stray quote"
   float level;        "Level"
   int[2] pair;        "Two numbers"
   )`;
 const rest=(name,score)=>[name,score,'+',0,0,'255,0,0','0.2265625','1,2,'].join('\t');
 const file=await openBigFile('https://hgdownload.example/x.bb',{fetch:rangeServer(bigFile({type:'bigBed',chroms:[['chr1',1000]],autoSql,fieldCount:11,definedFieldCount:9,blocks:[
  bedBlock(0,[[5,9,rest('before',1)],[9,9,rest('insertAtStart',2)],[10,20,rest('inside',3)]]),
  bedBlock(0,[[30,30,rest('insertAtEnd',4)],[31,40,rest('after',5)]]),
 ]})).fetch});
 const result=await file.query({chrom:'chr1',start:9,end:30});
 assert.deepEqual(result.rows.map(row=>row.name),['insertAtStart','inside','insertAtEnd']);
 assert.deepEqual(result.rows[1],{chrom:'chr1',chromStart:10,chromEnd:20,name:'inside',score:3,strand:'+',thickStart:0,thickEnd:0,reserved:'255,0,0',level:0.226562,pair:'1,2,'});
 assert.equal((await file.query({chrom:'chr1',start:0,end:1000,maxItemsOutput:2})).truncated,true);
});

test('ucsc() reads a big track from its file once an API response is reproduced exactly',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-big-')),priorData=process.env.BIOLENS_DATA,priorFetch=globalThis.fetch,api=[],server=rangeServer(wigFile());
 const response=(track,start,end,rows,extra={})=>({downloadTime:'2026:11:05T00:00:00Z',downloadTimeStamp:1793836800,genome:'hg38',trackType:'bigWig',track,chrom:'chr1',chromSize:1000,bigDataUrl:'/gbdb/hg38/x.bw',start,end,[track]:rows,...(rows.length?{itemsReturned:rows.length}:{}),...extra});
 process.env.BIOLENS_DATA=dir;
 globalThis.fetch=async(url,init)=>{
  url=String(url);
  if(url.startsWith('https://hgdownload.soe.ucsc.edu/gbdb/hg38/x.bw'))return server.fetch(url,init);
  const params=Object.fromEntries(url.split('?')[1].split(';').map(pair=>pair.split('=')));api.push(params);
  const start=Number(params.start),end=Number(params.end);
  // "good" matches the file; "bad" reports a value the file does not hold.
  const rows=[{chrom:'chr1',start:Math.max(100,start),end:Math.min(102,end),value:params.track==='bad'?6:7}];
  return new Response(JSON.stringify(response(params.track,start,end,rows)),{status:200,headers:{'content-type':'application/json'}});
 };
 try{
  const genome=await import('../server/genome.js?remote-big-file');
  const ask=(track,start)=>genome.ucsc('getData/track',{genome:'hg38',track,chrom:'chr1',start,end:start+3,maxItemsOutput:5000});
  assert.equal((await ask('good',100)).good[0].value,7);assert.equal(api.length,1);
  await new Promise(resolve=>setTimeout(resolve,100));await genome.flushBigTrackRecords();
  const record=JSON.parse(await fs.readFile(path.join(dir,'cache','big-tracks.json'),'utf8'))['hg38/good'];
  assert.equal(record.status,'verified');assert.deepEqual(record.header,{trackType:'bigWig'});
  const fromFile=await ask('good',101);
  assert.equal(api.length,1,'verified track no longer calls the API');
  assert.deepEqual(fromFile.good,[{chrom:'chr1',start:101,end:102,value:7}]);assert.equal(fromFile.bigDataUrl,'/gbdb/hg38/x.bw');
  await ask('bad',100);await new Promise(resolve=>setTimeout(resolve,100));await genome.flushBigTrackRecords();
  assert.equal(JSON.parse(await fs.readFile(path.join(dir,'cache','big-tracks.json'),'utf8'))['hg38/bad'].status,'rejected');
  await ask('bad',101);assert.equal(api.length,3,'a mismatching track stays on the API');
 }finally{globalThis.fetch=priorFetch;if(priorData===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=priorData;await fs.rm(dir,{recursive:true});}
});
