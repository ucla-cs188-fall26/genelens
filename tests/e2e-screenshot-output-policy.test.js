import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';

test('authored e2e screenshots write only to per-test output, not pinned source artifacts',async()=>{
  const directory=new URL('../e2e/',import.meta.url);
  let written=0,inMemory=0;
  for(const name of await readdir(directory)){
    if(!name.endsWith('.js'))continue;
    const source=await readFile(new URL(name,directory),'utf8');
    // Source policy for the direct object-literal screenshot calls used here.
    // Fail closed if a new calling shape is introduced, rather than silently
    // skipping it. This is not a replacement for capture raw-identity audits.
    const calls=[...source.matchAll(/\.screenshot\s*\(/g)];
    const options=[...source.matchAll(/\.screenshot\s*\(\s*\{([\s\S]*?)\}\s*\)/g)];
    assert.equal(options.length,calls.length,`${name}: review new screenshot calling shape`);
    for(const [,body] of options){
      if(/\bpath\s*:/.test(body)){
        assert.match(body,/\bpath\s*:\s*testInfo\.outputPath\(/,`${name}: screenshot must use testInfo.outputPath`);
        assert.doesNotMatch(body,/['"]artifacts[\\/]/,`${name}: pinned artifacts are inputs, not runtime outputs`);
        written++;
      }else inMemory++;
    }
  }
  assert.ok(written>0,'policy inspects screenshot writers');
  assert.ok(inMemory>0,'in-memory pixel assertions remain supported');
});
