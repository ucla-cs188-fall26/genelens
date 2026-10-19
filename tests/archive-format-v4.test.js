import test from 'node:test';import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {archiveSupplement,assertArchiveBounds} from '../shared/archive-format.js';
import {reconstructArchiveAncestor,preflightArchiveAncestor,verifyArchivePools} from '../shared/archive-ancestors.js';
import {inputHash} from '../shared/analysis-run.js';
import {parseImport,validateProjectBundle} from '../shared/import-format.js';
test('schema3 scientific supplements store once and repeated exports preserve exact original ancestors',async()=>{
 const work={id:'archive-pool',state:initialState(),initial:initialState(),events:[],revision:0,structureEvidence:[{id:'declared-fixture',resolver:'https://example.org/declared-structure',coordinateMap:{chains:[{sequence:'M',residues:[{index:1,atoms:[{x:0,y:0,z:0,occupancy:0}]}]}]},status:'partial',unknown:null}],structureCorrespondences:[{id:'declared-observation',mapping:{unavailable:[{start:1,end:2,reason:'unknown'}]}}]};
 const original=await createProjectArchive(work);assert.equal(original.version,5);assert.equal(original.workspace.structureEvidence,undefined);assert.deepEqual(archiveSupplement(original,'structureEvidence'),work.structureEvidence);validateProjectBundle(original);await verifyProjectArchive(original);
 let previous=original;for(let i=0;i<3;i++){const next=await createProjectArchive({...work,archivedSnapshots:previous.archive});await verifyProjectArchive(next);assert.equal(next.archive.snapshotPool.filter(item=>item.field==='structureEvidence').length,1);assert.equal(next.archive.snapshotPool.filter(item=>item.field==='structureCorrespondences').length,1);assert.ok(next.archive.snapshotPool.length<=6);assert.deepEqual(reconstructArchiveAncestor(next.archive,next.archive.ancestorIds[0]),previous.archive);assert.equal(await inputHash(previous.archive),next.archive.ancestorIds[0]);previous=next;}
 assert.equal(previous.archive.ancestorPool.length,3);assert.ok(JSON.stringify(previous).length<JSON.stringify(original).length*5);
 const parsed=parseImport(JSON.stringify(previous),{format:'project'});assert.deepEqual(archiveSupplement(parsed.project,'structureEvidence'),work.structureEvidence);
 for(const reference of previous.archive.sections.externalArtifacts.references){const actual=reference.location.split('/').slice(1).map(key=>key.replaceAll('~1','/').replaceAll('~0','~')).reduce((value,key)=>value[key],previous);assert.equal(actual,reference.identity);}
});
test('canonical key reordering preserves archive reexport while conflicting pool values reject',async()=>{
 const state=initialState(),work={id:'canonical-order',state,initial:state,events:[],revision:0,structureEvidence:[]};
 const original=JSON.parse(JSON.stringify(await createProjectArchive(work)));
 original.archive.snapshotPool=original.archive.snapshotPool.map(entry=>Object.fromEntries(Object.entries(entry).reverse()));
 await verifyProjectArchive(original);
 const next=await createProjectArchive({...work,archivedSnapshots:original.archive});await verifyProjectArchive(next);
 assert.deepEqual(archiveSupplement(next,'structureEvidence'),[]);
 const conflicting=structuredClone(original.archive);conflicting.snapshotPool.find(entry=>entry.field==='structureEvidence').value.push({invented:true});
 await assert.rejects(()=>createProjectArchive({...work,archivedSnapshots:conflicting}),/Archive snapshot checksum mismatch/);
});
test('pool verification still rejects missing root references and corruption in unreferenced ancestors',async()=>{
 const state=initialState(),work={id:'verified-pool-roots',state,initial:state,events:[],revision:0};
 const first=await createProjectArchive(work),second=await createProjectArchive({...work,archivedSnapshots:first.archive});
 assert.equal(second.archive.ancestorPool.length,1);
 const missing=structuredClone(second.archive);missing.ancestorIds=['0'.repeat(64)];
 await assert.rejects(()=>verifyArchivePools(missing),/Missing archive ancestor/);
 const duplicate=structuredClone(second.archive);duplicate.ancestorIds.push(duplicate.ancestorIds[0]);
 await assert.rejects(()=>verifyArchivePools(duplicate),/duplicate archive pools/);
 const unreferenced=structuredClone(second.archive);unreferenced.ancestorIds=[];unreferenced.ancestorPool[0].body.sections.document.state.name='tampered';
 await assert.rejects(()=>verifyArchivePools(unreferenced),/checksum mismatch/);
});

test('unknown/duplicate references, altered scientific values, cycles and generic UTF8 oversize reject',async()=>{
 const work={id:'bounds',state:initialState(),initial:initialState(),events:[],revision:0,structureEvidence:[]},archive=await createProjectArchive(work);
 for(const mutate of [value=>value.archive.supplements.push(value.archive.supplements[0]),value=>value.archive.supplements[0].result='unknown',value=>value.archive.snapshotPool[0].value.push({invented:true})]){const bad=structuredClone(archive);mutate(bad);await assert.rejects(()=>verifyProjectArchive(bad));}
 const cycle={};cycle.self=cycle;assert.throws(()=>assertArchiveBounds(cycle),/acyclic/);
 assert.throws(()=>parseImport('é'.repeat(5_000_001),{format:'fasta'}),/10 MB/);
 const deep={};let target=deep;for(let i=0;i<49;i++){target.next={};target=target.next;}assert.throws(()=>assertArchiveBounds(deep),/object budget/);
});
test('legacy archive remains importable and inherited original section hashes reconstruct exactly',async()=>{
 const work={id:'legacy',state:initialState(),initial:initialState(),events:[],revision:0,structureEvidence:[{status:'unknown',value:0,source:'Declared legacy fixture'}]},modern=await createProjectArchive(work),sections=structuredClone(modern.archive.sections);
 sections.document=structuredClone(work);sections.results.structures=work.structureEvidence;sections.results.inheritedArchive=null;sections.externalArtifacts.references=[];
 const legacyArchive={schema:'biolens-coherent-archive/1',replay:{mode:'stored-snapshots-and-ordered-events',executeScientificRequests:false,restoreActivePolicies:false},sections,checksums:Object.fromEntries(await Promise.all(Object.entries(sections).map(async([key,value])=>[key,await inputHash(value)])))},legacy={format:'biolens-project',version:3,workspace:work,archive:legacyArchive};legacy.integrity={algorithm:'SHA-256',digest:await inputHash(legacy)};
 await verifyProjectArchive(legacy);validateProjectBundle(legacy);assert.deepEqual(archiveSupplement(legacy,'structureEvidence'),work.structureEvidence);
 const next=await createProjectArchive({...work,archivedSnapshots:legacyArchive});await verifyProjectArchive(next);assert.deepEqual(reconstructArchiveAncestor(next.archive,next.archive.ancestorIds[0]),legacyArchive);
});
test('archive UTF8 byte boundary is exact, not JavaScript string length',()=>{
 const value=Array.from({length:33},()=> 'A'.repeat(960000));let remaining=32_000_000-Buffer.byteLength(JSON.stringify(value));for(let i=0;i<value.length&&remaining;i++){const add=Math.min(1_000_000-value[i].length,remaining);value[i]+='A'.repeat(add);remaining-=add;}
 assert.equal(Buffer.byteLength(JSON.stringify(value)),32_000_000);assertArchiveBounds(value);value[value.length-1]+='A';assert.throws(()=>assertArchiveBounds(value),/32 MB/);
 assert.throws(()=>assertArchiveBounds(Array.from({length:17},()=> 'é'.repeat(999999))),/32 MB/);
});
test('archive4M node budget accepts exact boundary and rejects one extra node',()=>{
 const values=Array(3_999_999).fill(null);assertArchiveBounds(values);values.push(null);assert.throws(()=>assertArchiveBounds(values),/object budget/);
});
test('logical ancestor expansion rejects before scientific cloning and strict slot parsing',()=>{
 const id='a'.repeat(64),snapshotId='b'.repeat(64),fields=['structureEvidence','structureCorrespondences','structureEvidenceFetch','computationRuns','alphafoldJobs','proteinSearchJobs'],results={structures:'structureEvidence',structureCorrespondences:'structureCorrespondences',structureEvidenceFetch:'structureEvidenceFetch',computations:'computationRuns',alphafoldJobs:'alphafoldJobs',proteinSearchJobs:'proteinSearchJobs'},pool=[];
 const chunks=Array.from({length:6},()=> 'A'.repeat(999999));
 for(const field of fields)pool.push({id:field===fields[0]?snapshotId:field.padEnd(64,'0'),field,value:chunks});
 const entry={id,body:{schema:'biolens-coherent-archive/1',sections:{document:{},results:{}},checksums:{}},hasInherited:false,inheritedId:null,originalSnapshotIds:null,originalAncestorIds:null,replacements:fields.map(field=>({slot:'results:'+field,snapshotId:pool.find(item=>item.field===field).id}))};
 const archive={snapshotPool:pool,ancestorPool:[entry],ancestorIds:[id]};
 // Stored pool itself is too big here; use one repeated same-kind snapshot at
 // all three permitted source slots, then three chained copies to exceed32MB.
 archive.snapshotPool=[pool[0]];entry.replacements=['document:structureEvidence','results:structureEvidence'].map(slot=>({slot,snapshotId}));
 const child={...structuredClone(entry),id:'c'.repeat(64)};entry.hasInherited=true;entry.inheritedId=child.id;archive.ancestorPool.push(child);
 const grandchild={...structuredClone(child),id:'d'.repeat(64)};child.hasInherited=true;child.inheritedId=grandchild.id;archive.ancestorPool.push(grandchild);
 const originalClone=globalThis.structuredClone;let clones=0;globalThis.structuredClone=(...args)=>{clones++;return originalClone(...args);};
 try{assert.throws(()=>preflightArchiveAncestor(archive,id),/32 MB|object budget/);assert.equal(clones,0);assert.throws(()=>reconstructArchiveAncestor(archive,id),/32 MB|object budget/);assert.equal(clones,0);}finally{globalThis.structuredClone=originalClone;}
 entry.replacements[0].slot='document:structureEvidence:extra';assert.throws(()=>preflightArchiveAncestor(archive,id),/slot/);
});
