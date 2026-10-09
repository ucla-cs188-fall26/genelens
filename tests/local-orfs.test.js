import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GENETIC_CODES,translateCodon,enumerateOrfs,resolveGeneticCode} from '../shared/local-orfs.js';
test('pinned NCBI tables retain known reassigned codons without silently using Standard',()=>{
  assert.equal(GENETIC_CODES.length,27);
  assert.equal(translateCodon('TGA',1),'*');assert.equal(translateCodon('TGA',2),'W');
  assert.equal(translateCodon('AGA',2),'*');assert.equal(translateCodon('ATA',2),'M');
  assert.equal(translateCodon('TGA',27),'X');assert.equal(translateCodon('ATG',999),'X');
});
test('validated code metadata overrides chosen defaults, unvalidated guesses do not',()=>{
  assert.equal(resolveGeneticCode({transl_table:2},1).geneticCode,1);
  assert.equal(resolveGeneticCode({validated:true,transl_table:2},1).geneticCode,2);
  assert.equal(resolveGeneticCode({validated:true},1).geneticCode,1);
});
test('alternative initiators translate as methionine only at initiation',()=>{
  const options={minLength:3,geneticCode:11,strands:['+'],frames:[1],startPolicy:'table'};
  assert.equal(enumerateOrfs('GTGGTGTAA',options).candidates[0].protein,'MV*');
  assert.equal(enumerateOrfs('GTGGTGTAA',{...options,startPolicy:'ATG'}).total,0);
});
test('mitochondrial code changes actual termination and sequence-only dual-use remains unresolved',()=>{
  const options={minLength:3,strands:['+'],frames:[1]};
  assert.equal(enumerateOrfs('ATGTGATAA',options).candidates[0].protein,'M*');
  assert.equal(enumerateOrfs('ATGTGATAA',{...options,geneticCode:2}).candidates[0].protein,'MW*');
  assert.equal(enumerateOrfs('ATGTGATAA',{...options,geneticCode:28}).status,'unresolved');
});
test('circular ORFs cross origin once with explicit segments, never repeat unbounded sequence',()=>{
  const result=enumerateOrfs('TAACCCATG',{minLength:3,strands:['+'],frames:[1],circular:true,partialPolicy:'complete-only'});
  assert.equal(result.total,1);assert.equal(result.candidates[0].protein,'M*');
  assert.deepEqual(result.candidates[0].segments,[{start:6,end:9},{start:0,end:3}]);assert.equal(result.candidates[0].wrapsOrigin,true);
  const noStop=enumerateOrfs('ATGAAA',{minLength:3,strands:['+'],circular:true});
  assert.ok(noStop.candidates.every(candidate=>candidate.length<=6&&candidate.partial));
});
test('reverse circular segments remain ascending genomic intervals in transcript order',()=>{
  const result=enumerateOrfs('CATGGGTTA',{minLength:3,strands:['-'],frames:[1],circular:true,partialPolicy:'complete-only'});
  assert.equal(result.candidates[0].protein,'M*');assert.deepEqual(result.candidates[0].segments,[{start:0,end:3},{start:6,end:9}]);
});
test('unknown triplets expose uncertain ends and complete-only excludes them',()=>{
  const options={minLength:3,strands:['+'],frames:[1]};
  assert.equal(enumerateOrfs('ATGAAANNNTAA',options).candidates[0].uncertainEnd,true);
  assert.equal(enumerateOrfs('ATGAAANNNTAA',{...options,partialPolicy:'complete-only'}).total,0);
  assert.equal(enumerateOrfs('ATGATGATGTAA',{...options,cap:1}).total,3);
});

test('circular and linear enumeration agree with independent per-start traversal',()=>{
  let seed=193;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
  for(const circular of [false,true])for(let trial=0;trial<100;trial++){
    const n=12+random()%70,sequence=Array.from({length:n},()=> 'ACGTN'[random()%5]).join('');
    const text=circular?sequence+sequence+sequence:sequence,expected=[];
    for(let start=0;start<n;start++){
      if(text.slice(start,start+3)!=='ATG')continue;
      let end=start,stop=false,uncertain=false;
      for(let i=start;i+3<=text.length&&i+3<=start+n;i+=3){
        if(!circular&&i+3>n)break;
        const codon=text.slice(i,i+3);
        if(/[^ACGT]/.test(codon)){uncertain=true;break;}
        end=i+3;
        if(translateCodon(codon)==='*'){stop=true;break;}
      }
      if(end-start>=3)expected.push({start,length:end-start,partial:!stop,uncertainEnd:uncertain});
    }
    const actual=enumerateOrfs(sequence,{minLength:3,circular,strands:['+'],cap:1000}).candidates.map(item=>({start:Number(item.id.split(':').at(-1)),length:item.length,partial:item.partial,uncertainEnd:item.uncertainEnd}));
    assert.deepEqual(actual.sort((a,b)=>a.start-b.start),expected,`${circular?'circular':'linear'} ${sequence}`);
  }
});
