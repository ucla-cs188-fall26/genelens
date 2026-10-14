import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url),url=new URL('../src/EvidenceStatus.jsx',import.meta.url);
let source=await readFile(url,'utf8');
source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
const {code}=await transform(source,{loader:'jsx',format:'esm'});
const {default:EvidenceStatus}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const tracks=[{id:'signal-a',kind:'signal',type:'bigWig',units:'CPM',features:[],status:'complete'},{id:'signal-b',kind:'signal',type:'bigWig',units:'CPM',features:[],status:'complete'}];
for(const layout of ['studio','immersive'])test(`${layout}: viewer signal scales omit mutations but retain evidence inspection and retrieval`,()=>{
 let writes=0;
 const props={tracks,onRetry(){},onCancel(){},onScale(){writes++;},onSharedScale(){writes++;}};
 const viewer=renderToStaticMarkup(React.createElement('div',{'data-layout':layout},React.createElement(EvidenceStatus,{...props,readOnly:true})));
 assert.match(viewer,/Signal scales are read-only/);assert.match(viewer,/Retry enabled evidence/);assert.match(viewer,/Stop evidence retrieval/);assert.match(viewer,/signal-a/);
 assert.doesNotMatch(viewer,/Lock scale|Automatic scale|Lock selected tracks together|Shared minimum/);assert.equal(writes,0);
 const editor=renderToStaticMarkup(React.createElement(EvidenceStatus,props));
 assert.match(editor,/Lock scale/);assert.match(editor,/Automatic scale/);assert.match(editor,/Shared minimum/);assert.doesNotMatch(editor,/Signal scales are read-only/);
});
test('shared App wiring gates viewer and replay callbacks independent of layout',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 const invocation=app.match(/<EvidenceStatus[^\n]+/)[0];
 assert.match(invocation,/readOnly=\{viewerProject\|\|historyIndex!==null\}/);
 assert.equal((invocation.match(/historyIndex===null&&!viewerProject\?/g)||[]).length,2);
});
