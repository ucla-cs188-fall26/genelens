import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {loadAnnotationTable,columnsFromSchema} from '../server/local-annotations.js';

const sql=`CREATE TABLE \`genesT\` (
  \`bin\` smallint(5) unsigned NOT NULL,
  \`name\` varchar(255) NOT NULL,
  \`chrom\` varchar(255) NOT NULL,
  \`strand\` char(1) NOT NULL,
  \`txStart\` int(10) unsigned NOT NULL,
  \`txEnd\` int(10) unsigned NOT NULL,
  \`exonStarts\` longblob NOT NULL,
  \`score\` int(11) DEFAULT NULL,
  \`name2\` varchar(255) NOT NULL,
  KEY \`chrom\` (\`chrom\`,\`bin\`)
);`;
// Deliberately not sorted by start: UCSC returns rows in dump order.
const rows=[[585,'B1','chrT','+',500,900,'500,',0,'GENEB'],[585,'A1','chrT','-',100,300,'100,','\\N','GENEA'],[585,'C1','chrT','+',300,301,'300,',7,'GENEC'],[585,'D1','chrU','+',0,50,'0,',0,'GENED']];
const meta={trackType:'genePred',dataTime:'2025-08-13T08:30:40',dataTimeStamp:1755099040,dataDownloadUrl:'http://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/genesT.txt.gz'};

async function annotationDir(){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-annotations-')),table=path.join(dir,'annotations','hg38');await fs.mkdir(table,{recursive:true});
 await fs.writeFile(path.join(table,'genesT.sql'),sql);await fs.writeFile(path.join(table,'genesT.json'),JSON.stringify(meta));
 await fs.writeFile(path.join(table,'genesT.txt.gz'),zlib.gzipSync(rows.map(row=>row.join('\t')).join('\n')+'\n'));
 return dir;
}

test('schema columns keep UCSC JSON types',()=>{
 assert.deepEqual(columnsFromSchema(sql).map(column=>[column.name,column.type]),[['bin','integer'],['name','string'],['chrom','string'],['strand','string'],['txStart','integer'],['txEnd','integer'],['exonStarts','string'],['score','integer'],['name2','string']]);
});

test('local table answers getData/track like UCSC: dump order, half-open overlap, truncation and empty windows',async()=>{
 const dir=await annotationDir();
 try{
  const table=await loadAnnotationTable(path.join(dir,'annotations'),'hg38','genesT');assert.equal(table.rowCount,4);
  const all=table.query({chrom:'chrT',start:0,end:1000,maxItemsOutput:5000});
  assert.deepEqual(all.genesT.map(row=>row.name),['B1','A1','C1'],'dump order, not start order');
  assert.deepEqual(all.genesT[1],{bin:585,name:'A1',chrom:'chrT',strand:'-',txStart:100,txEnd:300,exonStarts:'100,',score:null,name2:'GENEA'});
  assert.equal(all.itemsReturned,3);assert.equal(all.maxItemsLimit,undefined);
  assert.equal(all.trackType,'genePred');assert.equal(all.dataTime,meta.dataTime);assert.equal(all.dataTimeStamp,meta.dataTimeStamp);assert.equal(all.track,'genesT');
  assert.match(all.downloadTime,/^\d{4}:\d{2}:\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  assert.deepEqual(table.query({chrom:'chrT',start:300,end:500}).genesT.map(row=>row.name),['C1'],'a row ending at start or starting at end does not overlap');
  const truncated=table.query({chrom:'chrT',start:0,end:1000,maxItemsOutput:2});
  assert.deepEqual(truncated.genesT.map(row=>row.name),['B1','A1']);assert.equal(truncated.maxItemsLimit,true);assert.equal(truncated.dataDownloadUrl,meta.dataDownloadUrl);
  const empty=table.query({chrom:'chrX',start:0,end:10});assert.deepEqual(empty.genesT,[]);assert.equal('itemsReturned' in empty,false);
 }finally{await fs.rm(dir,{recursive:true});}
});

test('ucsc getData/track serves a downloaded table without contacting UCSC; other tracks still use the API',async()=>{
 const dir=await annotationDir(),priorData=process.env.BIOLENS_DATA,priorFetch=globalThis.fetch,requested=[];
 process.env.BIOLENS_DATA=dir;globalThis.fetch=async url=>{requested.push(String(url));throw Error('offline');};
 try{
  const {ucsc}=await import('../server/genome.js?local-annotations');
  const local=await ucsc('getData/track',{genome:'hg38',track:'genesT',chrom:'chrT',start:0,end:1000,maxItemsOutput:5000});
  assert.deepEqual(local.genesT.map(row=>row.name),['B1','A1','C1']);assert.equal(requested.length,0);
  for(const params of [{genome:'hg38',track:'genesT',chrom:'chrT',start:0,end:1000,hubUrl:'https://example.org/hub.txt'},{genome:'hg38',track:'missingTable',chrom:'chrT',start:0,end:10}])
   await assert.rejects(ucsc('getData/track',params));
  assert.ok(requested.length>=2&&requested.every(url=>url.startsWith('https://api.genome.ucsc.edu/')),'hub and absent tables go to the UCSC API');
 }finally{globalThis.fetch=priorFetch;if(priorData===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=priorData;await fs.rm(dir,{recursive:true});}
});
