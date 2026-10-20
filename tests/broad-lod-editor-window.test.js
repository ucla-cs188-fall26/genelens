import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../src/InlineSequenceEditor.jsx',import.meta.url),'utf8');
const start=source.indexOf('    if(composition.current)return;'),end=source.indexOf('\n  }, [range?.start',start),body=source.slice(start,end);
assert.ok(start>=0&&end>start);
function run(range){const calls=[],caret={current:{start:420,end:425}},previousRange={current:'420:425'},fn=Function('composition','range','previousRange','viewport','focused','sequence','toCanonical','windowStart','setWindowStart','caret','clippedEditorTarget','visible',body);fn({current:null},range,previousRange,null,{current:false},'A'.repeat(1000),(start,end)=>({start,end}),400,value=>calls.push(value),caret,()=>true,'A'.repeat(200));return {calls,caret,previousRange};}
test('actual range-layout effect retains bounded window and caret when working target becomes unresolved',()=>{const f=run(null);assert.deepEqual(f.calls,[]);assert.deepEqual(f.caret.current,{start:420,end:425});assert.equal(f.previousRange.current,'420:425');assert.match(source,/Working target unavailable — no editing interval is bound/);});
test('actual resolved zero boundary still intentionally selects insertion at origin',()=>{const f=run({start:0,end:0});assert.deepEqual(f.calls,[0]);assert.deepEqual(f.caret.current,{start:0,end:0});});
