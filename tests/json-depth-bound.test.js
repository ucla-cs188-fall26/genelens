import test from 'node:test';
import assert from 'node:assert/strict';
import {checkJSONDepth} from '../shared/json-depth-bound.js';

// Independent original character-by-character oracle, including malformed JSON:
// the optimization must not turn this guard into a different validation policy.
function exhaustive(raw,maximum){
  let depth=0,quoted=false,escaped=false;
  for(const character of raw){
    if(quoted){if(escaped)escaped=false;else if(character==='\\')escaped=true;else if(character==='"')quoted=false;}
    else if(character==='"')quoted=true;
    else if(character==='{'||character==='['){if(++depth>maximum)return false;}
    else if(character==='}'||character===']')depth--;
  }
  return true;
}
function bounded(raw,depth){try{checkJSONDepth(raw,depth);return true;}catch{return false;}}
test('depth guard skips DNA while retaining exact escaped quote/container semantics',()=>{
  const fixtures=[JSON.stringify({sequence:'ACGT'.repeat(25000),nested:{values:['\\','"','[',']','{','}']}}),
    '["\\\"[[[["]','"\\\\"[[[','"\\x"[[[','"\\💡"[[[', '[[[[',']]]][[[[','"unterminated[[[[', '\\[[['];
  for(const raw of fixtures)for(const depth of [0,1,2,3,32])assert.equal(bounded(raw,depth),exhaustive(raw,depth),JSON.stringify({raw:raw.slice(0,100),depth}));
});
test('structural scanner agrees with exhaustive oracle over 3000 seeded arbitrary strings',()=>{
  let seed=27;const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
  const alphabet=['{','}','[',']','"','\\','A','C',' ','\n','💡','\u0000'];
  for(let sample=0;sample<3000;sample++){
    const length=next()%400;let raw='';for(let i=0;i<length;i++)raw+=alphabet[next()%alphabet.length];
    const depth=next()%12;assert.equal(bounded(raw,depth),exhaustive(raw,depth),`sample ${sample}`);
  }
});
