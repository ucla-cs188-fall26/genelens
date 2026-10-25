import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const fixture=JSON.parse(await readFile(new URL('../fixtures/gene-model-work-before.json',import.meta.url),'utf8'));
const url=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const rewrite=(entry,overrides={})=>entry.source.replace(/from\s*(['"])(\.\.?\/[^'"]+)\1/g,(_,quote,path)=>'from '+JSON.stringify(overrides[path]||new URL(path,new URL('../../'+entry.path,import.meta.url)).href));
for(const name of ['geneAnnotation','transcriptPresentation','evidenceSources']){
 const entry=fixture[name],actual=createHash('sha1').update('blob '+Buffer.byteLength(entry.source)+'\0').update(entry.source).digest('hex');assert.equal(actual,entry.gitBlob,'Frozen original '+name+' source identity');
}
const genes=url(rewrite(fixture.geneAnnotation));
export const originalGeneAnnotation=await import(genes);
export const originalTranscriptPresentation=await import(url(rewrite(fixture.transcriptPresentation,{'./gene-annotation.js':genes})));
export const originalEvidenceSources=await import(url(rewrite(fixture.evidenceSources)));
export const originalGeneModelFixture=fixture;
