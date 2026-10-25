import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const fixture=JSON.parse(await readFile(new URL('../fixtures/canonical-transcript-before-work.json',import.meta.url),'utf8'));
const url=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
function rewrite(entry,overrides={}){
 const actual=createHash('sha1').update('blob '+Buffer.byteLength(entry.source)+'\0').update(entry.source).digest('hex');
 assert.equal(actual,entry.gitBlob,'Frozen original '+entry.path);
 return entry.source.replace(/from\s*(['"])(\.\.?\/[^'"]+)\1/g,(_,quote,path)=>'from '+JSON.stringify(overrides[path]||new URL(path,new URL('../../'+entry.path,import.meta.url)).href));
}
const display=url(rewrite(fixture.display));
export const originalTranscriptDisplay=await import(display);
export const originalTranscriptContext=await import(url(rewrite(fixture.context,{'./transcript-display.js':display})));
