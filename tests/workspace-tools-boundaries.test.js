import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { annotationCoordinates } from '../src/annotation-coordinates.js';

test('internal tool consumers import canonical implementations while public compatibility facade stays intact',async()=>{
  const consumers={
    'App.jsx':['ExactTools','AnchoredNoteEditor'],
    'AnnotationManager.jsx':['AnchoredNoteEditor'],
    'AnnotationManagerDialog.jsx':['AnnotationManager'],
    'WorkspaceImportDialog.jsx':['ImportPreview'],
    'FeatureListDialog.jsx':['FeatureList'],
  };
  for(const [file,names]of Object.entries(consumers)){
    const source=await readFile(new URL('../src/'+file,import.meta.url),'utf8');
    assert.doesNotMatch(source,/from ['"]\.\/WorkspaceTools\.jsx['"]/);
    for(const name of names)assert.match(source,new RegExp('import \\{\\s*'+name+'\\s*\\} from [\'"]\\./'+name+'\\.jsx[\'"]'));
  }
});

test('workspace tools compatibility facade preserves all five named exports', async () => {
  const source = await readFile(new URL('../src/WorkspaceTools.jsx', import.meta.url), 'utf8');
  const expected = ['AnchoredNoteEditor', 'ExactTools', 'AnnotationManager', 'ImportPreview', 'FeatureList'];
  const exports = [...source.matchAll(/export \{ (\w+) \} from '\.\/(\w+)\.jsx';/g)];
  assert.deepEqual(exports.map(match => [match[1], match[2]]), expected.map(name => [name, name]));
  assert.doesNotMatch(source, /function |useState|useEffect/);
  for (const name of expected) {
    const implementation = await readFile(new URL(`../src/${name}.jsx`, import.meta.url), 'utf8');
    assert.ok(implementation.includes(`export function ${name}(`));
    assert.doesNotMatch(implementation, /from ['"]\.\/WorkspaceTools\.jsx['"]/);
  }
});

test('annotation manager and note editor share the canonical coordinate formatter', async () => {
  for (const name of ['AnnotationManager', 'AnchoredNoteEditor']) {
    const source = await readFile(new URL(`../src/${name}.jsx`, import.meta.url), 'utf8');
    assert.match(source, /import \{ annotationCoordinates \} from '\.\/annotation-coordinates\.js';/);
    assert.doesNotMatch(source, /const annotationCoordinates\s*=/);
  }
  assert.equal(annotationCoordinates({ start: 0, end: 3 }), 'Project 1–3');
  assert.equal(annotationCoordinates({ start: 0, end: 0, anchor: { kind: 'boundary' } }), 'Project boundary · before the first base (base 1)');
  assert.equal(annotationCoordinates({ start: 105, end: 105, anchor: { kind: 'boundary' } }), 'Project boundary · between bases 105 and 106');
  assert.equal(annotationCoordinates({ start: 5, end: 10, anchor: { domain: 'reference', assembly: 'hg38', contig: 'chr11' } }), 'hg38 chr11:6–10 · Reference');
});

test('import preview retains same-directory canonical worker parser dependency', async () => {
  const source = await readFile(new URL('../src/ImportPreview.jsx', import.meta.url), 'utf8');
  assert.match(source, /import \{ parseImportInWorker \} from '\.\/parse-import-worker\.js';/);
  const parser = await readFile(new URL('../src/parse-import-worker.js', import.meta.url), 'utf8');
  assert.match(parser, /new Worker\(new URL\('\.\/import-worker\.js',import\.meta\.url\),\{type:'module'\}\)/);
});
