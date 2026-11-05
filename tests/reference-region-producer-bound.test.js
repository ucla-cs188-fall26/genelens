import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {hasDependencyReadContext} from '../server/dependency-read-context.js';
// Full actual producer functions, not a reconstructed response builder. Avoid
// importing genome.js because its cache/broker are outside this pure contract.
const source=await readFile(new URL('../server/genome.js',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module'});
const declaration=name=>{const nodes=ast.program.body.filter(node=>node.type==='ExportNamedDeclaration'&&node.declaration&&(node.declaration.id?.name===name||node.declaration.declarations?.some(item=>item.id.name===name)));assert.equal(nodes.length,1);return source.slice(nodes[0].declaration.start,nodes[0].declaration.end);};
const organisms=Function(declaration('organisms')+';return organisms;')();
function producer(upstream,controls={}){return Function('organisms','ucsc','defaultTracks','trackData','hasDependencyReadContext','const localSequence=async()=>null;\n'+declaration('genomeId')+'\n'+declaration('region')+'\nreturn region;')(organisms,async(...args)=>{controls.calls?.push(args);return upstream;},async()=>controls.defs??[],async()=>controls.track??{},hasDependencyReadContext);}
const keys=['genome','chrom','start','end','sequence','source','tracks','warnings','fetchedAt'].sort();

test('actual tracks=false canonical100kb response fits1MiB for every allowed assembly and maximum current store identity',async()=>{
 const bases='acgtryswkmbdhvn'.repeat(Math.ceil(100000/14)).slice(0,100000),metadata='界'.repeat(400000),calls=[];
 const region=producer({dna:bases,dataTime:'not a version guarantee',arbitraryMetadata:metadata},{calls});
 for(const {id:genome} of organisms){const result=await region({genome,chrom:'c'.repeat(256),start:4999900000,end:5000000000,tracks:false},{kind:'foreground'});
  assert.deepEqual(Object.keys(result).sort(),keys);assert.equal(result.sequence,bases.toUpperCase());assert.deepEqual(result.tracks,[]);assert.deepEqual(result.warnings,[]);assert.equal(result.source,'UCSC');assert.equal(result.sourceVersion,undefined);assert.equal(result.arbitraryMetadata,undefined);assert.equal(result.dataTime,undefined);assert.ok(result.fetchedAt.length<=27);
  const bytes=Buffer.byteLength(JSON.stringify(result),'utf8');assert.ok(bytes<100600,genome+' exact canonical response bytes='+bytes);assert.ok(bytes<1024*1024);
 }
 assert.equal(calls.length,organisms.length);assert.ok(calls.every(call=>call[0]==='getData/sequence'&&call[1].end-call[1].start===100000&&call[3].kind==='foreground'));
});

test('original optional tracks DTO is not silently subjected to the scoped P1 bound or stripped',async()=>{
 const track={features:[{id:'original',start:0,end:1}],source:'UCSC'},region=producer({dna:'N'},{defs:[{id:'genes',label:'Genes'}],track});
 const result=await region({genome:'hg38',chrom:'chr1',start:0,end:1,tracks:true});assert.deepEqual(Object.keys(result).sort(),keys);assert.equal(result.sequence,'N');assert.deepEqual(result.tracks,[{id:'genes',label:'Genes',...track}]);assert.equal(result.tracks[0].features,track.features);
});
