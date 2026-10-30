import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {resolveFeatureContext} from '../shared/feature-context.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
const require=createRequire(import.meta.url);
const actualPartInspection=await actualJsxCompiler()(new URL('../src/TranscriptPartInspection.jsx',import.meta.url));
const actualOriginalRecords=await actualJsxCompiler()(new URL('../src/ObservedOriginalRecords.jsx',import.meta.url));
const actualMetadata=await actualJsxCompiler()(new URL('../src/OriginalMetadataInspection.jsx',import.meta.url));
let source=await readFile(new URL('../src/WorkspaceInspector.jsx',import.meta.url),'utf8');
// Static tree boundary only; real useId/IDREF behavior is exercised by mounted intent tests.
source=source.replace(/import React,\{useId(?:,useCallback)?\} from 'react';/,"import React from 'react'; const useId=()=> 'static-inspector-action'; const useCallback=callback=>callback;").replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`)
 .replace("import {MousePointer2,X,ArrowUpRight,GitBranch,ChevronRight} from 'lucide-react';",'const MousePointer2="i-pointer",X="i-close",ArrowUpRight="i-link",GitBranch="i-history",ChevronRight="i-right";')
 .replace("import WindowResize from './PersistedWindowResize.jsx';",'const WindowResize="test-resize";')
 .replace("import AnnotationInspection from './AnnotationInspection.jsx';",'const AnnotationInspection="test-annotation-inspection";')
 .replace("import SavedAnnotationRegions from './SavedAnnotationRegions.jsx';",'const SavedAnnotationRegions="test-saved-regions";')
 .replace("from './TranscriptPartInspection.jsx'",`from ${JSON.stringify(actualPartInspection)}`)
 .replace("from './ObservedOriginalRecords.jsx'",`from ${JSON.stringify(actualOriginalRecords)}`)
 .replace("from './OriginalMetadataInspection.jsx'",`from ${JSON.stringify(actualMetadata)}`)
 .replace("from '../shared/human-sequence-target.js'",`from '${new URL('../shared/human-sequence-target.js',import.meta.url).href}'`)
 .replace("from '../shared/feature-context.js'",`from '${new URL('../shared/feature-context.js',import.meta.url).href}'`);
const {code}=await transform(source,{loader:'jsx',format:'esm'}),Inspector=(await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}
function defaults(){return {open:true,width:320,selected:null,annotationInspection:null,isLive:true,decode:value=>String(value||''),assembly:'hg38',chrom:'chr11',annotationLibrary:[],sequenceLength:2000,gcContent:42.5,annotationCount:3,source:'UCSC',user:{id:'u',name:'User',color:'#123456'},peers:[]};}

test('actual inspector labels original fields by source without attributing user imports to UCSC',()=>{
 const details={transcriptId:'tx-0',phase:0,sourceSegment:{start:120,end:140}},open=()=>{};
 for(const assembly of ['custom','hg38']){
  const selected={kind:'Transcript CDS',name:'Imported transcript',start:120,end:140,strand:'-',details},tree=Inspector({...defaults(),assembly,chrom:assembly==='custom'?'transcripts':'chr11',source:assembly==='custom'?'User import':'UCSC',selected,onOpenFeature:open}),all=nodes(tree);
  const metadata=all.find(node=>node.type?.name==='OriginalMetadataInspection');assert.ok(metadata);assert.equal(metadata.props.value,details);assert.equal(metadata.props.selection,selected);
  assert.ok(!text(tree).includes('UCSC feature details'));
  const links=all.filter(node=>node.props?.className==='button ucsc-link');
  assert.equal(links.length,assembly==='custom'?0:1);
  if(links.length)assert.match(links[0].props.href,/db=hg38&position=chr11:121-140/);
  const action=all.find(node=>node.type==='button'&&text(node)===(assembly==='custom'?'Frame working feature':'Open editable reference sequence'));assert.equal(action.props.disabled,false);assert.equal(action.props.onClick,open);
 }
 const empty=text(Inspector(defaults()));assert.ok(empty.includes('source metadata'));assert.ok(!empty.includes('coordinates and UCSC metadata'));
});

test('production inspector preserves host/resize/stats/library and unique collaborator DOM',()=>{
 const props=defaults(),close=()=>{},history=()=>{},region={genome:'hg38',chrom:'chr11',start:999,annotations:[{label:'Saved region'}]};props.annotationLibrary=[region];props.peers=[{user:props.user},{user:{id:'p',name:'Peer',guest:true,color:'#abcdef'}}];
 const tree=Inspector({...props,onClose:close,onHistory:history}),all=nodes(tree);
 assert.equal(tree.type,'aside');assert.equal(tree.props.className,'inspector open');assert.deepEqual(all.find(n=>n.type==='test-resize').props,{label:'properties',maxWidth:600,anchoredRight:true,persistedWidth:320});assert.equal(all.find(n=>n.props?.['aria-label']==='Close inspector').props.onClick,close);
 assert.ok(text(tree).includes('Follow your curiosity'));assert.ok(text(tree).includes('42.5%'));
 const saved=all.find(n=>n.type==='test-saved-regions');assert.ok(saved);assert.equal(saved.props.regions,props.annotationLibrary);assert.equal(saved.props.regions[0],region);
 const collaborators=all.filter(n=>n.props?.className==='collaborator');assert.deepEqual(collaborators.map(n=>n.key),['u','p']);assert.ok(text(collaborators[0]).includes('(you)'));assert.ok(text(collaborators[1]).includes('Guest researcher'));assert.equal(all.find(n=>n.type==='button'&&text(n).includes('Explore version history')).props.onClick,history);
 const closed=Inspector({...props,open:false});assert.equal(closed.props.className,'inspector');assert.ok(nodes(closed).some(n=>n.props?.className==='inspector-section'),'closed presentation stays mounted');
});

test('saved annotation inspection delegates the already-resolved canonical identity without ordinary feature fallback',()=>{
 const inspection={status:'active',boundary:true,label:'Latest note',start:105,end:105},show=()=>{},browse=()=>{},selected={kind:'Annotation',label:'Old snapshot',start:900,end:999};
 for(const isLive of [true,false]){
  const tree=Inspector({...defaults(),selected,annotationInspection:inspection,isLive,onShowProject:show,onBrowseReference:browse}),all=nodes(tree),note=all.find(n=>n.type==='test-annotation-inspection');
  assert.equal(tree.props.className,'inspector open has-selection');assert.deepEqual(note.props,{inspection,isLive,onShowProject:show,onBrowseReference:browse});assert.ok(!all.some(n=>n.props?.className==='inspection'));assert.ok(!all.some(n=>n.props?.className==='ucsc-link'));
 }
});

test('ordinary feature inspector retains details, explicit/fallback URLs and inspect action delegation',()=>{
 const open=()=>{},selected={kind:'Gene',name:'Feature',description:'Source evidence',start:10,end:20,strand:'-',details:{score:5,metadata:{source:'provider'}}},tree=Inspector({...defaults(),selected,onOpenFeature:open}),all=nodes(tree);
 assert.ok(text(tree).includes('Source evidence'));const details=all.find(n=>n.type?.name==='OriginalMetadataInspection');assert.equal(details.props.value,selected.details);assert.deepEqual(Object.keys(details.props.value),['score','metadata']);assert.equal(details.props.value.metadata.source,'provider');
 const link=all.find(n=>n.type==='a');assert.equal(link.props.href,'https://genome.ucsc.edu/cgi-bin/hgTracks?db=hg38&position=chr11:11-20');assert.equal(link.props.rel,'noreferrer');assert.equal(link.props.target,'_blank');assert.equal(all.find(n=>n.type==='button'&&text(n)==='Open editable reference sequence').props.onClick,open);
 const explicit=nodes(Inspector({...defaults(),selected:{...selected,url:'https://example.test/evidence'}})).find(n=>n.type==='a');assert.equal(explicit.props.href,'https://example.test/evidence');
});

test('App retains canonical resolver/frame/browse controllers and original ordinary-feature length guard',async()=>{
 const app=(await readFile(new URL('../src/App.jsx',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
 assert.match(app,/annotationInspection=useMemo\(\(\)=>work\?resolveAnnotationInspection\(selected,\{workspaceId:work\.id,documentState:inspectionDocument\}\)/);
 assert.match(app,/<WorkspaceInspector[\s\S]*?onShowProject=\{showInspectedProject\} onBrowseReference=\{browseInspectedReference\}/);
 assert.ok(app.includes('  function showInspectedProject(){'));assert.ok(app.includes('  async function browseInspectedReference(){'));
 assert.match(app,/onOpenFeature=\{openInspectedFeature\}/);
 const start=app.indexOf('  async function openInspectedFeature(){'),end=app.indexOf('  async function frameGene()',start),body=app.slice(start,end);assert.ok(start>=0&&end>start);
 for(const length of [100,100001]){const calls=[],env={selected:{start:100,end:100+length},state:{genome:'hg19',chrom:'chr3'},annotationInspection:null,historyIndex:null,draftPending:false,navigationPreviewRef:{current:null},resolveFeatureContext,setNotice:()=>{},loadRegion:(...args)=>calls.push(args)};await Function('env',`with(env){${body};return openInspectedFeature();}`)(env);assert.equal(calls.length,length<=100000?1:0);if(calls.length)assert.deepEqual(calls[0],['hg19','chr3',100,100+length,Math.max(12,length)]);}
 assert.match(app,/onHistory=\{\(\) => activatePanel\("history"\)\}/);
 assert.doesNotMatch(source,/useState|resolveAnnotationInspection\(|loadRegion\(/);
});
