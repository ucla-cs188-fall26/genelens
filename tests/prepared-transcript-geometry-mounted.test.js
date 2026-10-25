import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mountedSceneEvidence} from './helpers/staged-scene-fixture.js';
import {originalTranscriptDisplay} from './helpers/canonical-transcript-original.js';
const THREE=createRequire(import.meta.url)('three');

for(const renderer of ['GeneStructure','Molecule'])for(const strand of ['+','-'])test(`actual ${renderer} ${strand} geometry consumes scheduled original raw parts and exact source phase`,()=>mountedSceneEvidence(async f=>{
 const exons=[{start:5,end:12},{start:20,end:25}],metadata={id:'TX',status:'ready',strand,exons,cdsStart:6,cdsEnd:25,cdsSegments:[{start:6,end:12,phase:2},{start:20,end:24,phase:1}],stopCodonSegments:[{start:24,end:25}]},details={exonStarts:'5,20,',exonEnds:'12,25,',transcriptModel:metadata},gene={id:'TX',name:'SIMULATED geometry',start:5,end:25,strand,details},track={id:'genes',kind:'genes',source:'SIMULATED',sourceVersion:'v1',features:[gene]};
 const expected=originalTranscriptDisplay.transcriptDisplaySegments({...gene,transcriptSource:{track:track.id,source:track.source,sourceVersion:track.sourceVersion}});
 let insideWork=false,outsideExons=0,outsideParts=0;
 Object.defineProperty(details,'exonStarts',{enumerable:true,get(){if(!insideWork)outsideExons++;return '5,20,';}});Object.defineProperty(metadata,'exons',{enumerable:true,get(){if(!insideWork)outsideParts++;return exons;}});
 const step=f.scheduler.step.bind(f.scheduler);f.scheduler.step=()=>{insideWork=true;try{step();}finally{insideWork=false;}};
 await f.render({strand,data:{...f.props.data,tracks:[track]}});await f.scheduler.drain();
 assert.equal(outsideExons,0);assert.equal(outsideParts,0);const meshes=f.transcriptMeshes();assert.ok(meshes.length);assert.equal(meshes.reduce((total,mesh)=>total+mesh.count,0),Math.min(128,expected.length));
 for(const mesh of meshes){mesh.__r3f.handlers.onClick({object:mesh,instanceId:0,point:new THREE.Vector3(1,2,3),ctrlKey:true,stopPropagation(){}});const [part,options]=f.selected.at(-1),original=expected.find(candidate=>candidate.id===part.id);assert.ok(original);assert.deepEqual(part,original);assert.equal(Object.hasOwn(part,'track'),false);assert.equal(Object.hasOwn(part,'sourceVersion'),false);assert.deepEqual(options,{world:[1,2,3],zoom:true});}
},{renderer}));
