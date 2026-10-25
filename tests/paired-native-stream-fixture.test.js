import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {canonicalWireRows,evidenceWireResponse} from './helpers/evidence-wire-response.js';
import {readEvidenceProgress} from '../shared/evidence-progress-wire.js';

const installers=await Promise.all(['v5-paired-selected-reference-browser-stream.spec.js','v5-paired-selected-reference-stable-inputs.spec.js'].map(async name=>{const source=await readFile(new URL('../e2e/'+name,import.meta.url),'utf8'),ast=parse(source,{sourceType:'module'}),node=ast.program.body.find(node=>node.type==='FunctionDeclaration'&&node.id.name==='installPairedBodyFixture');return {name,source:source.slice(node.start,node.end)};}));
const intents=[{id:'a',catalogId:'catalog-a',sourceTrack:'provider-a',kind:'genes'}];
function fixture(installer){
 const window={fetch(){throw Error('Unexpected uncontrolled request');}};
 vm.runInNewContext(`(()=>{const canonicalWireRows=${canonicalWireRows.toString()};const evidenceWireResponse=${evidenceWireResponse.toString()};(${installer.source})(${JSON.stringify(intents)});})();`,{window,location:{href:'http://fixture/'},URL,Response,ReadableStream,TextEncoder,DOMException,JSON});
 return window;
}
const trackURL='http://fixture/api/track?delivery=progressive&genome=hg38&chrom=chr1&id=catalog-a&start=0&end=1024';

for(const installer of installers){
test(installer.name+': serialized paired native fixture emits a real strict ROOT newline consumed by the original decoder, with EOF held',async()=>{
 const window=fixture(installer),response=await window.fetch(trackURL),reader=response.body.getReader(),first=await reader.read();
 assert.equal(first.done,false);assert.equal(first.value.at(-1),10);
 const packet=JSON.parse(new TextDecoder().decode(first.value));assert.equal(packet.type,'page');assert.equal(packet.page.features[0].details.transcriptModel.id,'model-a');await reader.cancel();
 const signal=new AbortController(),cleanup=[],pages=[];
 const again=await window.fetch(trackURL,{signal:signal.signal});
 await assert.rejects(readEvidenceProgress(again,{expected:{source:packet.source,chrom:packet.chrom,start:packet.start,end:packet.end,requestedSourceVersion:packet.requestedSourceVersion},signal:signal.signal,onPage:page=>{pages.push(page);signal.abort();},onReaderCleanup:value=>cleanup.push(value)}),{name:'AbortError'});
 assert.equal(pages.length,1);assert.equal(cleanup[0].status,'confirmed');assert.equal(window.__selectedEvidenceBodies.snapshot().at(-1).cancelled,true);
});

test(installer.name+': serialized paired native fixture refuses already aborted E and P reads before recording a body',async()=>{
 const window=fixture(installer),controller=new AbortController();controller.abort();
 for(const url of [trackURL,'http://fixture/api/region?purpose=transcript-flank&start=0&end=20'])await assert.rejects(window.fetch(url,{signal:controller.signal}),{name:'AbortError'});
 assert.equal(window.__selectedEvidenceBodies.snapshot().length,0);
});

}
