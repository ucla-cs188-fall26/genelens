import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url);
async function production(name){
 let source=await readFile(new URL(`../src/${name}.jsx`,import.meta.url),'utf8');
 source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`)
 .replace("import {Share2} from 'lucide-react';",'const Share2="test-share-icon";')
 .replace("import Modal from './WorkspaceModal.jsx';",'const Modal="test-canonical-modal";')
 .replace("import TrackCatalog from './TrackCatalog.jsx';",'const TrackCatalog="test-track-catalog";');
 const {code}=await transform(source,{loader:'jsx',format:'esm'});
 return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
}
const Share=await production('WorkspaceShareDialog'),Catalog=await production('SourceCatalogDialog');
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}

test('production share dialog preserves canonical modal, controlled role/invite and owner-only replacement presentation',()=>{
 const close=()=>{},role=()=>{},replace=()=>{},copy=()=>{};
 for(const replaceAllowed of [false,true]){
  const tree=Share({invite:'https://example.test/?invite=token',role:'viewer',replaceAllowed,onClose:close,onRoleChange:role,onReplace:replace,onCopy:copy}),all=nodes(tree);
  assert.equal(tree.type,'test-canonical-modal');assert.equal(tree.props.title,'Collaborate on this genome');assert.equal(tree.props.onClose,close);assert.equal(tree.key,null);
  const invitation=all.find(n=>n.type==='input');assert.equal(invitation.props.readOnly,true);assert.equal(invitation.props['aria-label'],'Invitation link');assert.equal(invitation.props.value,'https://example.test/?invite=token');
  const selector=all.find(n=>n.type==='select');assert.equal(selector.props.value,'viewer');assert.equal(selector.props.onChange,role);assert.deepEqual(selector.props.children.map(n=>n.props.value),['editor','viewer']);
  const replacement=all.find(n=>n.type==='button'&&text(n)==='Replace invitation with selected role');assert.equal(replacement.props.disabled,!replaceAllowed);assert.equal(replacement.props.onClick,replace);assert.equal(all.find(n=>n.type==='button'&&text(n)==='Copy invitation').props.onClick,copy);
  assert.ok(text(tree).includes('Creating a new invitation replaces the previous link. Existing members keep access.'));
 }
});

test('production source catalog retains workspace/assembly child key and guarded callback promise',()=>{
 const close=()=>{},tracks=[{id:'gene'}],onAdd=()=>Promise.reject(new Error('Original permission failure'));
 for(const [workspaceId,genome] of [['A','hg38'],['A','hg19'],['B','hg38']]){
  const tree=Catalog({workspaceId,genome,enabledTracks:tracks,onAdd,onClose:close});assert.equal(tree.type,'test-canonical-modal');assert.equal(tree.props.title,'UCSC track catalog');assert.equal(tree.props.onClose,close);
  const child=tree.props.children;assert.equal(child.type,'test-track-catalog');assert.equal(child.key,workspaceId+':'+genome);assert.equal(child.props.workspaceId,workspaceId);assert.equal(child.props.genome,genome);assert.equal(child.props.enabledTracks,tracks);assert.equal(child.props.onAdd,onAdd);
 }
});

test('App catalog validates latest workspace/assembly and propagates actual writes and rejection',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),scope=app.indexOf('<SourceCatalogDialog '),start=app.indexOf('onAdd={payload=>{',scope)+'onAdd={payload=>{'.length,end=app.indexOf('          }}',start),body=app.slice(start,end);assert.ok(scope>=0&&end>start);
 const work={id:'A'},state={genome:'hg38'},workRef={current:{id:'A',state:{genome:'hg38'}}},calls=[],action=(...args)=>{calls.push(args);return Promise.resolve('accepted');};
 const makeCallback=({isCatalogOwnerCurrent=()=>true,historyIndex=null,readOnlyProject=false}={})=>Function('work','state','workRef','browsingState','action','isCatalogOwnerCurrent','historyIndex','readOnlyProject',`return payload=>{${body}}`)(work,state,workRef,value=>value,action,isCatalogOwnerCurrent,historyIndex,readOnlyProject);
 const callback=makeCallback(),payload={id:'track'};
 assert.equal(await callback(payload),'accepted');assert.deepEqual(calls,[['track',payload]]);
 workRef.current={id:'B',state:{genome:'hg38'}};await assert.rejects(callback(payload),/workspace or assembly changed/);workRef.current={id:'A',state:{genome:'hg19'}};await assert.rejects(callback(payload),/workspace or assembly changed/);assert.equal(calls.length,1);
 workRef.current={id:'A',state:{genome:'hg38'}};
 for(const unavailable of [{isCatalogOwnerCurrent:()=>false},{historyIndex:0},{readOnlyProject:true}])await assert.rejects(makeCallback(unavailable)(payload),/workspace or assembly changed/);
 assert.equal(calls.length,1,'Actual App guard never dispatches retired, replay or viewer Add');
 assert.match(app,/modal === "tracks" && <SourceCatalogDialog workspaceId=\{work\.id\} genome=\{state\.genome\} enabledTracks=\{work\.state\.tracks\}/);
});

test('App share keeps canonical guarded replace, controlled role and clipboard fallback callbacks',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),scope=app.indexOf('<WorkspaceShareDialog '),start=app.indexOf('onCopy={async () => {',scope)+'onCopy={async () => {'.length,end=app.indexOf('            }}',start),body=app.slice(start,end);assert.ok(scope>=0&&end>start);
 for(const denied of [false,true]){
  const calls=[],clipboard={writeText:async value=>{calls.push(['copy',value]);if(denied)throw new Error('Denied');}},copy=Function('navigator','invite','inviteStatus','setNotice',`return async()=>{${body}}`)({clipboard},'original invitation','ready',value=>calls.push(['notice',value]));await copy();assert.deepEqual(calls,[['copy','original invitation'],['notice',denied?'Select and copy the invitation link above.':'Invitation copied.']]);
 }
 assert.match(app,/modal === "share" && <WorkspaceShareDialog invite=\{invite\} role=\{inviteRole\} effectiveRole=\{inviteEffectiveRole\} status=\{inviteStatus\}/);assert.match(app,/replaceAllowed=\{work\.owner===user\?\.id\}/);assert.match(app,/onRoleChange=\{e=>setInviteRole\(e\.target\.value\)\} onReplace=\{\(\)=>share\(true\)\}/);assert.ok(app.includes('  async function share('),'Canonical async/session controller remains App-owned');
});
