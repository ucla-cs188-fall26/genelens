// Reviewed shared evidence presentation/fallback routing only; complete BasePairs body and original lifecycle assertions unchanged.
// Reviewed optional private P lookup/guide/label-ready port; default original lookup retained.
// Complete BasePairs body is byte-identical; actual owned caller parity tested separately.
// Reviewed applyAction default wrapper and private metadata copy mode; original molecule/edit reducer paths unchanged.
// Reviewed selected annotation header copy and restore roster routing; original edit/base effects retained.
// Reviewed annotation-removal copy-on-write routing; original molecule/edit assertions retained.
// Reviewed freeform create/remove copy-on-write dispatch; existing edit/base effects and lifecycle assertions retained.
// Reviewed native exact-record gene palette binding and forwarding; original Canvas/base effects retained.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {BASE_COLORS,complement} from '../shared/model.js';

// Reuse the existing actual Fiber/THREE/Drei mounted fixture, not a second
// renderer implementation. Its native ReactDOM output adapter does not execute
// WebGL or prove shader compilation, GPU uploads, browser cost or latency.
const templateURL=new URL('./static-scene-caption-mounted.test.js',import.meta.url);
const pins={
 // Reviewed additive diagnostic child and original measurement forwarding only;
 // no original geometry/color/glyph effect or lifecycle oracle changed.
 // Reviewed tagged readiness and unknown-scaffold range-color priority only;
 // scientific source, geometry effects and lifetime assertions remain actual.
 // Reviewed private current-reference lookup/pick/frame guards and actor input;
 // no geometry algorithm/effect ordering or original lifecycle oracle changed.
 // Reviewed staged evidence consumer and independent gene/transcript lifetime
 // guards; original BasePairs geometry/effect bodies remain unchanged.
 // Reviewed complete source-routing delta: token binding on original gene
 // projections only; base geometry, glyphs, selection and edit effects unchanged.
 // Reviewed complete guarded per-source batch routing delta in gene projection;
 // all original BasePairs geometry/color/glyph effects and budgets unchanged.
 // Reviewed GeneStructure staged nonGene consumer and committed transcript
 // membership gates only; Molecule/BasePairs effect bodies remain unchanged.
 // Reviewed scheduled complete Gene catalogue/view consumer; those same
 // Molecule/BasePairs effects are still unchanged.
 // Root reviewed owned selected-part/source-membership scheduling and raw
 // geometry delivery; original BasePairs geometry/color/glyph effects unchanged.
 // Reviewed owned transcript preparation/gate/callback routing only; actual
 // BasePairs geometry, resource effects and lifecycle assertions remain intact.
 // Reviewed additive actual-render readiness child/prop; existing onInspectTranscript
 // and prepared-source gates retained; geometry/effect computations unchanged.
 // Reviewed sole additive current half-bond diagnostic closure/role; original
 // matrices, edit buffers and canonical contexts unchanged.
 // Reviewed additive committed enabled-layer observers and their props only;
 // original staged gates, transcript callbacks and all base effects retained.
 // Reviewed status/caption prose relocation only; all original BasePairs effects and geometry are unchanged.
 // Reviewed constructor-owned GeneStructure span buffers/gates and label wrapper;
 // original Molecule/BasePairs geometry, edits and lifecycle effects unchanged.
 // Reviewed only pure destructured parameter order; entire renderer body and BasePairs are byte-identical.
 // Reviewed current source-capsule/structural-parts routing and existing
 // transcript inspection forwarding; base effects unchanged, pairing prose repaired.
 // Reviewed per-model paid visual gates for ordinary markers and GeneStructure
 // rows/labels only. BasePairs, edit effects and all lifecycle oracles unchanged.
 // Reviewed only source-gated GeneStructure span prose relocation into View
 // information; BasePairs, geometry/edit effects and lifecycle assertions unchanged.
 // Reviewed signal-observation preparation, visual gate and physical child ACK
 // forwarding only; complete BasePairs body and original assertions unchanged.
 // Reviewed exactly two local overlay-owner splits; original transcript owner,
 // complete BasePairs body and original lifecycle assertions unchanged.
 '../src/SceneMolecularRenderers.jsx':'92725b17e3170a76d605f67484cace2c1ad6f043',
 // Reviewed platform-only secondary/framing dispatch; original geometry and lifecycle bodies unchanged.
 // Reviewed exact canonical splice validation extraction; original edit and
 // BasePairs lifecycle computations/oracles remain unchanged.
 // Reviewed annotation-only copied roster; original edit reducer and effects unchanged.
 // Reviewed exact pure DNA utility move/re-export; canonical reducer and
 // geometry/edit effects are byte-identical and public helpers keep identity.
 '../shared/model.js':'461b990a0e703ec994dbc5667d38e222654431c0',
 // Reviewed fixture compilation of actual new JSX observer, no stub or oracle change.
 // Reviewed actual registry/provider+stable DOM capture; geometry fixture/effect anchors and all lifecycle assertions retained.
 './static-scene-caption-mounted.test.js':'7da432ae4d6025520f39d34fa5a8ec1dd69d272c',
};
for(const [path,expected] of Object.entries(pins)){
 const raw=await readFile(new URL(path,import.meta.url)),body=Buffer.from(raw.toString('utf8').replace(/\r\n/g,'\n'));
 const blob=createHash('sha1').update(`blob ${body.length}\0`).update(body).digest('hex');
 assert.equal(blob,expected,`Reviewed source blob changed: ${path}; review proof before updating pin`);
}
let fixtureSource=await readFile(templateURL,'utf8');
const end=fixtureSource.indexOf("test('actual Molecule held draft");assert.ok(end>0);
fixtureSource=fixtureSource.slice(0,end);
function replaceOnce(source,needle,replacement){assert.equal(source.split(needle).length,2,`Unique fixture anchor: ${needle}`);return source.replace(needle,replacement);}
// Delegating source-local observations: preserve all actual effect bodies,
// ordering, dependencies and scientific computations. No classifier stubs or
// global serialization observers are installed.
const effectAnchors=[
 ['matrix','    // Base substitutions change glyphs/colors, not positions or pick bounds.'],
 ['color','    const color=new THREE.Color(),ranges=selectedIntervals||(selectedRange?[selectedRange]:[]);let dirty=false;'],
 ['glyph','    const color=new THREE.Color(),glyph=labelGeometry.attributes.glyph,letterColor=labelGeometry.attributes.letterColor;let glyphDirty=false,colorDirty=false;'],
];
fixtureSource=replaceOnce(fixtureSource,'const compiledMolecule=await compile(imports(molecularSource,molecularURL,{',`
  let countedSource=molecularSource;
  for(const [label,anchor] of ${JSON.stringify(effectAnchors)}){
   assert.equal(countedSource.split(anchor).length,2);
   countedSource=countedSource.replace(anchor,'globalThis.__moleculeLifecycleEffects.push('+JSON.stringify(label)+');\\n'+anchor);
  }
  const compiledMolecule=await compile(imports(countedSource,molecularURL,{`);
fixtureSource=replaceOnce(fixtureSource,'async heldDraft(){',`async substitution(offset,base){
    state=applyAction(state,{id:'actual-substitution-'+(++serial),type:'edit',payload:{start:offset,end:offset+1,sequence:base,strand:'+'}});draftPending=false;
    await render({state,data:projectEvidenceData(context(),null),selectedRange:{start:offset+1,end:offset+1}});
   },
   async heldDraft(){`);
const fixtureRequire=createRequire(templateURL);
fixtureSource=fixtureSource.replace(/^import (.+?) from (['"])([^'"]+)\2;/gm,(original,binding,quote,path)=>{
 if(path.startsWith('node:'))return original;
 const target=path.startsWith('.')?new URL(path,templateURL).href:pathToFileURL(fixtureRequire.resolve(path)).href;
 return `import ${binding} from ${JSON.stringify(target)};`;
});
fixtureSource=fixtureSource.replaceAll('import.meta.url',JSON.stringify(templateURL.href));
const {default:fixture}=await import('data:text/javascript;base64,'+Buffer.from(fixtureSource+'\nexport default fixture;').toString('base64'));

test('composed actual Molecule/BasePairs substitutions and same-DNA model updates preserve resources; only required effects execute',async()=>{
 const previous=globalThis.__moleculeLifecycleEffects;globalThis.__moleculeLifecycleEffects=[];
 try{await fixture(async f=>{
  const meshes=()=>{const result=[];f.store.scene.traverse(node=>{if(node.isInstancedMesh)result.push(node);});assert.equal(result.length,4);return result;};
  const initial=meshes(),[picks,bonds,sugars,letters]=initial;
  const effects=()=>Object.fromEntries(['matrix','color','glyph'].map(label=>[label,globalThis.__moleculeLifecycleEffects.filter(value=>value===label).length]));
  assert.deepEqual(effects(),{matrix:1,color:1,glyph:1});
  const resources=initial.map(mesh=>({mesh,geometry:mesh.geometry,material:mesh.material,matrix:mesh.instanceMatrix,color:mesh.instanceColor,attributes:{...mesh.geometry.attributes}}));
  const atlas=letters.material.uniforms.atlas.value,defines=structuredClone(letters.material.defines||{}),shader=[letters.material.vertexShader,letters.material.fragmentShader],versions=initial.map(mesh=>mesh.instanceMatrix.version),matrices=initial.map(mesh=>Array.from(mesh.instanceMatrix.array));
  const disposal=new Map(),watched=new Set([...initial.flatMap(mesh=>[mesh.geometry,mesh.material]),atlas]);
  for(const resource of watched){disposal.set(resource,0);resource.addEventListener('dispose',()=>disposal.set(resource,disposal.get(resource)+1));}
  const calls={matrix:0,bounds:0};
  for(const mesh of initial)for(const [method,key] of [['setMatrixAt','matrix'],['computeBoundingSphere','bounds']]){const original=mesh[method];mesh[method]=function(...args){calls[key]++;return Reflect.apply(original,this,args);};}
  const stable=()=>{
   assert.deepEqual(meshes(),initial);
   for(const entry of resources){assert.equal(entry.mesh.geometry,entry.geometry);assert.equal(entry.mesh.material,entry.material);assert.equal(entry.mesh.instanceMatrix,entry.matrix);assert.equal(entry.mesh.instanceColor,entry.color);assert.deepEqual(Object.keys(entry.geometry.attributes),Object.keys(entry.attributes));for(const [name,attribute] of Object.entries(entry.attributes))assert.equal(entry.geometry.attributes[name],attribute);}
   assert.equal(letters.material.uniforms.atlas.value,atlas);assert.deepEqual(letters.material.defines||{},defines);assert.deepEqual([letters.material.vertexShader,letters.material.fragmentShader],shader);
   assert.deepEqual(initial.map(mesh=>mesh.instanceMatrix.version),versions);assert.deepEqual(initial.map(mesh=>Array.from(mesh.instanceMatrix.array)),matrices);assert.deepEqual(calls,{matrix:0,bounds:0});assert.ok([...disposal.values()].every(value=>value===0));
  };
  const correctBase=(offset,base)=>{
   assert.equal(f.props.state.sequence[offset],base);assert.equal(letters.geometry.attributes.glyph.getX(offset*2),'ACGTRYSWKMBDHVN'.indexOf(base));assert.equal(letters.geometry.attributes.glyph.getX(offset*2+1),'ACGTRYSWKMBDHVN'.indexOf(complement(base)));
   // Caret lies after the substituted base, so this is its ordinary base color.
   const actual=bonds.instanceColor.array.slice(offset*6,offset*6+3),expected=new (bonds.material.color.constructor)(BASE_COLORS[base]).toArray();actual.forEach((value,index)=>assert.ok(Math.abs(value-expected[index])<1e-6));
  };
  const original=f.props.state.sequence;
  await f.heldDraft();stable();assert.deepEqual(effects(),{matrix:1,color:1,glyph:1});assert.equal(f.props.state.sequence,original);
  await f.substitution(0,'T');stable();correctBase(0,'T');assert.equal(f.props.state.sequence,'T'+original.slice(1));assert.deepEqual(effects(),{matrix:1,color:2,glyph:2});
  const firstGlyphVersion=letters.geometry.attributes.glyph.version,firstColorVersion=bonds.instanceColor.version;
  // This control is a real immutable model output with identical DNA, not a
  // transport acknowledgement or proof of actual App reconciliation;
  // it may rerun effects, but must not allocate resources or mark equal data dirty.
  await f.substitution(0,'T');stable();correctBase(0,'T');assert.deepEqual(effects(),{matrix:1,color:3,glyph:2});assert.equal(letters.geometry.attributes.glyph.version,firstGlyphVersion);assert.equal(bonds.instanceColor.version,firstColorVersion);
  await f.substitution(1,'A');stable();correctBase(0,'T');correctBase(1,'A');assert.equal(f.props.state.sequence,'TA'+original.slice(2));assert.deepEqual(effects(),{matrix:1,color:4,glyph:3});assert.ok(letters.geometry.attributes.glyph.version>firstGlyphVersion);
  await f.render({view:{...f.props.view,layout:'immersive',dockOpen:true,dockHeight:20}});stable();assert.deepEqual(effects(),{matrix:1,color:4,glyph:3});
  await f.portal({current:f.containerB});stable();assert.deepEqual(effects(),{matrix:1,color:4,glyph:3});
  // Changing the Molecule workspace prop alone does not remount this subtree.
  // The following explicit unmount/remount is a fixture lifetime control, not
  // proof of the actual App's owner/layout host reconciliation policy.
  await f.render({workspaceId:'next-owner'});stable();
  await f.remount();assert.notEqual(meshes()[1],bonds);assert.notEqual(meshes()[3].material,letters.material);assert.equal(disposal.get(atlas),1);assert.equal(disposal.get(letters.geometry),1);assert.equal(disposal.get(letters.material),1);assert.deepEqual(effects(),{matrix:2,color:5,glyph:4});
  await f.close();
 });}finally{if(previous===undefined)delete globalThis.__moleculeLifecycleEffects;else globalThis.__moleculeLifecycleEffects=previous;}
});

