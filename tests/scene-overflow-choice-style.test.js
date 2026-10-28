import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {transform} from 'esbuild';

const require=createRequire(import.meta.url);
const source=await readFile(new URL('../src/SceneOverflowChoice.jsx',import.meta.url),'utf8');
const isolated=source.replace("from '../shared/platform-shortcuts.js'",`from ${JSON.stringify(new URL('../shared/platform-shortcuts.js',import.meta.url).href)}`).replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`);
const {code}=await transform(isolated,{loader:'jsx',format:'esm'});
const {default:OverflowChoice}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const records=Array.from({length:129},(_,index)=>({name:`Part ${index}`,start:index*4,end:index*4+2}));
const markup=()=>renderToStaticMarkup(React.createElement(OverflowChoice,{records,label:'129 transcript parts · 128 displayed',onSelect(){}}));

test('actual overflow chooser uses its own readable control class, not peer badge styling',()=>{
  const html=markup();
  assert.match(html,/<label class="scene-overflow-choice">/);
  assert.doesNotMatch(html,/class="scene-user"/);
});

test('overflow control styling supplies opaque foreground/background and minimum readable qualifier size',async()=>{
  // Source contract only: actual browser bounds, contrast and actionability
  // require native evidence and are not established by CSS text inspection.
  const css=await readFile(new URL('../src/styles.css',import.meta.url),'utf8');
  const rule=css.match(/\.scene-overflow-choice\s*\{([^}]+)\}/)?.[1];
  assert.ok(rule,'Dedicated control rule must exist');
  assert.match(rule,/font-size:\s*12px/);
  assert.match(rule,/color:\s*#[a-f\d]{6}/i);
  assert.match(rule,/background:\s*#[a-f\d]{6}/i);
  assert.doesNotMatch(rule,/white-space:\s*nowrap/);
});

test('styling repair retains actual first-page record inventory and pagination controls',()=>{
  const html=markup();
  assert.equal((html.match(/<option /g)||[]).length,101);
  assert.match(html,/value="99"/);
  assert.doesNotMatch(html,/value="100"/);
  assert.match(html,/<button(?=[^>]*aria-label="Previous overflow records")(?=[^>]*disabled="")[^>]*>/);
  assert.match(html,/aria-label="Next overflow records"/);
  assert.match(html,/1\/2/);
});
