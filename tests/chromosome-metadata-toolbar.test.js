import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {chromosomeMetadataMessage} from '../shared/chromosome-metadata-message.js';
const require=createRequire(import.meta.url);
async function load(name){let source=await readFile(new URL('../src/'+name+'.jsx',import.meta.url),'utf8');source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace("from '../shared/scene-tool-label.js'",`from ${JSON.stringify(new URL('../shared/scene-tool-label.js',import.meta.url).href)}`).replace(/import \{([^}]+)\} from 'lucide-react';/g,(_,names)=>'const '+names.split(',').map(n=>n+'="icon"').join(',')+';').replace("from './settings-destination-context.js'",`from ${JSON.stringify(new URL('../src/settings-destination-context.js',import.meta.url).href)}`).replace("import {StudioToolShelf} from './StudioChrome.jsx';",'const StudioToolShelf="shelf";').replace("import Modal from './WorkspaceModal.jsx';",'const Modal="canonical-modal";');const {code}=await transform(source,{loader:'jsx',format:'esm'});return (await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;}
const Toolbar=await load('WorkspaceViewportToolbar'),Dialog=await load('ChromosomeMetadataDialog');
function nodes(n){return !n||typeof n!=='object'?[]:[n,...[n.props?.children].flat(Infinity).flatMap(nodes)];}
function text(n){return n==null||typeof n==='boolean'?'':typeof n!=='object'?String(n):[n.props?.children].flat(Infinity).map(text).join('');}
test('one first-flow status preserves full exact error and GET-only retry delegate; ready/custom omit it',()=>{
 const error='SIMULATED long failure',message=chromosomeMetadataMessage('hg19',{status:'error',error},false);let retries=0,details=0;
 const tree=Toolbar({metadataAssembly:'hg19',metadataStatus:'error',metadataMessage:message,onRetryMetadata:()=>retries++,onMetadataDetails:()=>details++});
 const toolbar=nodes(tree).find(n=>n.props?.className==='viewer-toolbar has-metadata-status'),status=nodes(tree).filter(n=>n.props?.role==='status');assert.equal(status.length,1);assert.equal(toolbar.props.children[0],status[0]);assert.equal(status[0].props['aria-label'],'Chromosome metadata');assert.match(text(status[0]),/Chromosome metadata unavailable for hg19/);assert.match(text(status[0]),/SIMULATED long failure/);assert.equal(retries,0);assert.equal(details,0);
 const buttons=nodes(status[0]).filter(n=>n.type==='button');assert.equal(buttons[0].props.disabled,false);buttons[0].props.onClick();buttons[1].props.onClick();assert.equal(retries,1);assert.equal(details,1);
 for(const state of ['ready',undefined])assert.equal(nodes(Toolbar({metadataStatus:state})).filter(n=>n.props?.role==='status').length,0);
 const pending=nodes(Toolbar({metadataStatus:'pending'})).find(n=>n.type==='button'&&text(n)==='Retry chromosome metadata');assert.equal(pending.props.disabled,true);
});
test('details use canonical modal and full ordinary visible text without another status/autofocus',()=>{
 const message='Full SIMULATED metadata error',retry=()=>{},close=()=>{},tree=Dialog({message,pending:true,onRetry:retry,onClose:close});assert.equal(tree.type,'canonical-modal');assert.equal(tree.props.onClose,close);assert.equal(tree.props.title,'Chromosome metadata details');assert.ok(text(tree).includes(message));assert.equal(nodes(tree).filter(n=>n.props?.role==='status').length,0);assert.equal(nodes(tree).some(n=>n.props?.autoFocus),false);const button=nodes(tree).find(n=>n.type==='button');assert.equal(button.props.onClick,retry);assert.equal(button.props.disabled,true);
});
test('retained sizes report refresh failure and open details become ready without invoking close',()=>{
 const unavailable={status:'error',error:'SIMULATED failed refresh'},message=chromosomeMetadataMessage('hg19',unavailable,true);assert.match(message,/refresh unavailable/);assert.match(message,/last verified sizes remain available/);
 const tree=Toolbar({metadataAssembly:'hg19',metadataStatus:'error',metadataKnownSizes:true,metadataMessage:message});assert.ok(text(tree).includes('hg19: refresh failed'));assert.equal(text(tree).includes('hg19: sizes unavailable'),false);
 let closed=0;const close=()=>closed++;const before=Dialog({message,pending:false,onClose:close}),ready=Dialog({message:chromosomeMetadataMessage('hg19',{status:'ready'},true),pending:false,onClose:close});assert.equal(before.type,ready.type);assert.ok(text(ready).includes('Chromosome metadata for hg19 is available.'));assert.equal(text(ready).includes('unavailable'),false);assert.equal(closed,0);assert.equal(ready.props.onClose,close);
});
test('App status lives outside scene isolation; toolbar scroll and original metadata epoch controller remain',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),css=await readFile(new URL('../src/v4.css',import.meta.url),'utf8');assert.equal(app.includes('aria-label="Chromosome metadata"'),false);assert.match(app,/metadataStatus=\{state.genome==='custom'\?'ready':currentChromosomeMetadataStatus.status\}/);assert.match(app,/onRetryMetadata=\{retryChromosomeMetadata\}/);assert.match(app,/onMetadataDetails=\{\(\)=>setModal\('chromosome-metadata'\)\}/);assert.match(app,/modal === 'chromosome-metadata' && <ChromosomeMetadataDialog/);assert.match(app,/current\.token!==chromosomeMetadataToken\|\|current\.epoch!==chromosomeMetadataRetry\|\|current.pending/);assert.match(css,/viewer-toolbar\.has-metadata-status[^}]*overflow-x:auto/);assert.match(css,/viewer-toolbar\.has-metadata-status >[^}]*flex:0 0 auto/);
});
