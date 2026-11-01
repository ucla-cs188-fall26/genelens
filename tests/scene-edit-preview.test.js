import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
import {intendedEditFixture,queuedShiftedEditFixture} from './helpers/intended-edit-fixture.js';
import {projectIntendedEdit} from '../shared/edit-presentation-projection.js';
import {broadSceneFeaturePosition} from '../shared/scene-chromosome-layout.js';

// Geometry-only leaf adapter. Actual JSX/hooks/projection stay real; Line/Html
// boundaries are symbolic here, not GPU, portal layout or visibility proof.
const aliases=new Map([
 [new URL('../src/StableLine.jsx',import.meta.url).href,'data:text/javascript,export default "test-line";'],
 [new URL('../src/ScenePresentationContext.jsx',import.meta.url).href,'data:text/javascript,export const Html="test-html",SceneViewInformation="test-view-information";'],
]);
const {planSceneEditPreview,intendedPreviewBases}=await import(await actualJsxCompiler({aliases})(new URL('../src/SceneEditPreview.jsx',import.meta.url)));
test('new-base excerpt comes from the exact intended body, never acknowledged geometry offsets',()=>{
 const f=queuedShiftedEditFixture('+');
 // Deliberately different acknowledged and intended offsets. At the scene
 // interval the intended draft contains source bases, not the inserted AA.
 const projection={status:'ready',counts:{inserted:2},afterInterval:{start:102,end:104},intendedInterval:{start:104,end:106}};
 assert.match(intendedPreviewBases(f.intendedEdit,projection,'+'),/new bases AA$/);
 assert.match(intendedPreviewBases(f.intendedEdit,projection,'-'),/new bases TT$/);
});

test('broad count uses actual mapped representative and explicitly names disjoint coverage',()=>{
 const f=intendedEditFixture(),projection={status:'ready',kind:'substitution',counts:{removed:2,inserted:2},persistence:'saving',coordinateDomain:'acknowledged-working',mappedPieceCount:2,mappedIntervals:[{start:152,end:153},{start:155,end:156}],representativePosition:152,afterInterval:{start:152,end:152},marks:[{kind:'substitution',interval:{start:152,end:153},count:1},{kind:'substitution',interval:{start:155,end:156},count:1}]};
 const plan=planSceneEditPreview({projection,state:f.state,view:f.view,chromosomes:f.chromosomes,level:'chromosome'});
 assert.deepEqual(plan.position,broadSceneFeaturePosition({genome:f.state.genome,chrom:f.state.chrom,start:152,end:152},f.state,f.chromosomes,'chromosome'));
 assert.match(plan.label,/2 mapped pieces/);assert.equal(plan.lines.length,1);
});
for(const strand of ['+','-'])test(`${strand}: scene preview plans exact bounded shapes, no canonical mutation or interaction ownership`,()=>{
 const f=intendedEditFixture(undefined,strand),before=JSON.stringify(f),projection=projectIntendedEdit(f.intendedEdit),plan=planSceneEditPreview({...f,projection,level:'sequence'});
 assert.equal(plan.lines.length,1);assert.equal(plan.lines[0].kind,'substitution');assert.deepEqual(plan.lines[0].points[0],[-5.5,-1.5,.6]);assert.deepEqual(plan.lines[0].points[1],[0,-1.5,.6]);
 assert.match(plan.label,/Intended substitution/);assert.match(plan.label,/2.*2/);assert.equal(JSON.stringify(f),before);assert.ok(plan.lines.every(line=>line.points.length<=5));
});
test('insertions/deletions use distinct shapes and labels; broad LOD count follows actual source geometry without framing',()=>{
 for(const [kind,payload]of [['insertion',{start:2,end:2,sequence:'TT'}],['deletion',{start:2,end:4,sequence:''}]]){
  const f=intendedEditFixture(payload),projection=projectIntendedEdit(f.intendedEdit),plan=planSceneEditPreview({...f,projection,level:'sequence'});assert.equal(plan.lines[0].kind,kind);assert.match(plan.label,new RegExp(kind));
 }
 const f=intendedEditFixture({start:2,end:2,sequence:'TT'}),projection=projectIntendedEdit(f.intendedEdit);
 const chrom=planSceneEditPreview({...f,projection,level:'chromosome'});assert.deepEqual(chrom.position,[-2.75,0,.85]);assert.equal(chrom.lines.length,1);assert.match(chrom.label,/1 intended edit/);
 const genome=planSceneEditPreview({...f,projection,level:'genome'});assert.deepEqual(genome.position,[-9.799999999999999,.375,.85]);
});
test('unavailable mapping/outside window never invents a target; large insertion stays constant-size',()=>{
 const f=intendedEditFixture(),nonspatial=planSceneEditPreview({...f,projection:{status:'nonspatial',counts:{removed:2,inserted:2,delta:0},marks:[]},level:'sequence'});assert.equal(nonspatial.lines.length,0);assert.match(nonspatial.label,/mapping unavailable/i);
 const outside=planSceneEditPreview({...f,projection:projectIntendedEdit(f.intendedEdit),view:{center:1000,span:8},level:'sequence'});assert.equal(outside.lines.length,0);assert.match(outside.label,/outside/i);
 const large=intendedEditFixture({start:2,end:4,sequence:'A'.repeat(50000)}),plan=planSceneEditPreview({...large,projection:projectIntendedEdit(large.intendedEdit),level:'sequence'});assert.ok(plan.lines.length<=2);assert.ok(JSON.stringify(plan).length<4096);
});
test('actual scene assembly adds one optional leaf inside the existing canonical strand group, no App wiring',async()=>{
 const scene=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');assert.equal((scene.match(/<SceneEditPreview /g)||[]).length,1);assert.match(scene,/intendedEdit=\{props.intendedEdit\}/);
 const leaf=await readFile(new URL('../src/SceneEditPreview.jsx',import.meta.url),'utf8');assert.match(leaf,/projectIntendedEdit/);assert.doesNotMatch(leaf,/onClick|onPointer|useFrame|invalidate\(|setRange|updateView/);assert.doesNotMatch(leaf,/<Html/);assert.match(leaf,/<SceneViewInformation title="Intended edit"/);assert.match(leaf,/raycast=\{noRaycast\}/);
});

for(const strand of ['+','-'])test(`${strand}: prior queued insertion does not paint latest intended offsets over different acknowledged bases`,()=>{
 const f=queuedShiftedEditFixture(strand),projection=projectIntendedEdit(f.intendedEdit);
 assert.equal(projection.status,'ready');assert.deepEqual(projection.afterInterval,{start:104,end:106});
 assert.equal(f.state.sequence.slice(2,4),'CC');assert.equal(f.intendedEdit.draft.sequence.slice(4,6),'AA');
 const plan=planSceneEditPreview({...f,projection,level:'sequence'});assert.deepEqual(plan.lines,[]);assert.match(plan.label,/intended.*coordinate|acknowledged.*mapping/i);
});
