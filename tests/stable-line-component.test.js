import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React, {act, createRef, StrictMode} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';
const require = createRequire(import.meta.url);
// Fiber's Node export is CJS: match its Three singleton, just as Vite matches
// the ESM singleton in production. Mixing both gives false instanceof failures.
const {Color, Vector2, Vector3} = require('three');

// Exercise the production JSX with the actual Fiber reconciler, not a replica of
// its effects. Only GPU submission is inert; no browser or WebGL claim is made.
const sourceUrl = new URL('../src/StableLine.jsx', import.meta.url);
const source = (await readFile(sourceUrl, 'utf8')).replace(/from\s+(['"])([^'"]+)\1/g,
  (_, quote, specifier) => `from ${quote}${specifier.startsWith('.') ? new URL(specifier, sourceUrl).href : pathToFileURL(require.resolve(specifier)).href}${quote}`);
const {code} = await transform(source, {loader: 'jsx', format: 'esm'});
const {default: StableLine} = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

async function fixture() {
  const canvas = {width: 640, height: 480};
  const renderer = {domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}};
  const root = createRoot(canvas);
  await root.configure({gl: renderer, size: {width: 640, height: 480, top: 0, left: 0}, frameloop: 'never', dpr: 1});
  const ref = createRef();
  return {
    ref,
    async render(props, strict = false) {
      await act(async () => root.render(strict ? React.createElement(StrictMode, null, React.createElement(StableLine, {...props, ref})) : React.createElement(StableLine, {...props, ref})));
    },
    async resize() { await act(async () => root.configure({size: {width: 800, height: 600, top: 0, left: 0}, frameloop: 'never'})); },
    async remove() { await act(async () => root.render(null)); },
    async close() { await act(async () => root.unmount()); },
  };
}

function disposalCount(resource) {
  let count = 0;
  resource.addEventListener('dispose', () => count++);
  return () => count;
}
function attribute(geometry, name) {
  const value = geometry.getAttribute(name);
  return Array.from({length: value.count}, (_, index) => Array.from({length: value.itemSize}, (_, component) => value.getComponent(index, component)));
}

test('mounted StableLine updates attachments/distances without disposing its material; type swaps and final cleanup', async () => {
  const f = await fixture();
  try {
    await f.render({points: [[0,0,0], [3,0,0], [3,4,0]], dashed: true, lineWidth: 2, color: '#ff0000', dashSize: 0.4, gapSize: 0.2, opacity: 0.6, transparent: true, userData: {id: 'line'}});
    const line = f.ref.current, material = line.material, firstGeometry = line.geometry;
    const materialDisposals = disposalCount(material), firstDisposals = disposalCount(firstGeometry);
    assert.equal(line.isLine2, true);
    assert.deepEqual(attribute(firstGeometry, 'instanceDistanceStart'), [[0], [3]]);
    assert.deepEqual(attribute(firstGeometry, 'instanceDistanceEnd'), [[3], [7]]);
    assert.equal(material.defines.USE_DASH, '');
    assert.equal(material.linewidth, 2);
    assert.equal(material.color.getHex(), 0xff0000);
    assert.equal(material.dashSize, 0.4);
    assert.equal(material.gapSize, 0.2);
    assert.equal(material.opacity, 0.6);
    assert.equal(material.transparent, true);
    assert.equal(line.userData.id, 'line');
    await f.render({points: [new Vector2(0,0), new Vector3(0,6,0)], dashed: false, linewidth: 5, lineWidth: 9, color: '#00ff00'});
    assert.equal(f.ref.current, line);
    assert.notEqual(line.geometry, firstGeometry);
    assert.equal(line.material, material);
    assert.deepEqual(attribute(line.geometry, 'instanceDistanceEnd'), [[6]]);
    assert.equal(firstDisposals(), 1);
    assert.equal(materialDisposals(), 0);
    assert.equal('USE_DASH' in material.defines, false);
    assert.equal(material.linewidth, 5);
    assert.equal(material.color.getHex(), 0x00ff00);
    const secondDisposals = disposalCount(line.geometry);
    await f.render({segments: true, points: [[0,0,0], [0,2,0], [10,0,0], [10,5,0]], dashed: true});
    const segmentLine = f.ref.current;
    assert.notEqual(segmentLine, line);
    assert.equal(segmentLine.isLineSegments2, true);
    assert.equal(segmentLine.isLine2, undefined);
    assert.equal(segmentLine.material, material);
    assert.equal(segmentLine.geometry.type, 'LineSegmentsGeometry');
    assert.deepEqual(attribute(segmentLine.geometry, 'instanceDistanceStart'), [[0], [2]]);
    assert.deepEqual(attribute(segmentLine.geometry, 'instanceDistanceEnd'), [[2], [7]]);
    assert.equal(secondDisposals(), 1);
    assert.equal(materialDisposals(), 0);
    const lastDisposals = disposalCount(segmentLine.geometry);
    await f.remove();
    assert.equal(f.ref.current, null);
    assert.equal(lastDisposals(), 1);
    assert.equal(materialDisposals(), 1);
  } finally { await f.close(); }
});

test('mounted StrictMode StableLine preserves colors, size and resources through effect replay', async (t) => {
  const {LineMaterial} = require('three-stdlib');
  const originalDispose = LineMaterial.prototype.dispose;
  const disposeSpy = t.mock.method(LineMaterial.prototype, 'dispose', function () { return originalDispose.call(this); });
  const f = await fixture();
  try {
    const points = [[0,0,0], [1,0,0]];
    await f.render({points, vertexColors: [[1,0,0,0.5], [0,1,0,0.8]]}, true);
    assert.equal(disposeSpy.mock.callCount(), 0, 'StrictMode mount/effect replay must not dispose any line material');
    const line = f.ref.current, material = line.material, geometry = line.geometry;
    const materialDisposals = disposalCount(material), geometryDisposals = disposalCount(geometry);
    assert.equal(material.vertexColors, true);
    assert.equal(material.transparent, true);
    assert.equal(geometry.getAttribute('instanceColorStart').itemSize, 4);
    assert.equal(material.color.getHex(), 0xffffff);
    assert.deepEqual(material.resolution.toArray(), [640,480]);
    await f.resize();
    assert.deepEqual(material.resolution.toArray(), [800,600]);
    assert.equal(f.ref.current.geometry, geometry);
    assert.equal(materialDisposals(), 0);
    await f.render({points, vertexColors: [new Color(1,0,0), new Color(0,0,1)]}, true);
    assert.equal(line.material, material);
    assert.equal(geometryDisposals(), 1);
    assert.equal(material.transparent, false);
    assert.deepEqual(attribute(line.geometry, 'instanceColorEnd'), [[0,0,1]]);
    await f.remove();
    assert.equal(materialDisposals(), 1);
    assert.equal(disposeSpy.mock.callCount(), 1);
  } finally { await f.close(); }
});
