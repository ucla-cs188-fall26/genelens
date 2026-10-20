import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {dockVisibility,initialLayoutPreferences,mergeArrangement,splitPresentation} from '../shared/layout-preferences.js';

test('editor and tracks own independent visibility and share only the dock container',()=>{
 for(const dockOpen of [false,true])for(const tracksOpen of [false,true]){
  assert.deepEqual(dockVisibility({dockOpen,tracksOpen}),{editorOpen:dockOpen,tracksVisible:tracksOpen,containerOpen:dockOpen||tracksOpen});
 }
 const flags={dockOpen:false,tracksOpen:false},before={...flags};
 assert.deepEqual(dockVisibility(flags,{graphicsLost:true}),{editorOpen:true,tracksVisible:true,containerOpen:true});
 assert.deepEqual(dockVisibility(flags,{keepDraftDock:true}),{editorOpen:true,tracksVisible:false,containerOpen:true});
 assert.deepEqual(flags,before,'Temporary fallback/protected draft must not rewrite preferences');
});
test('legacy default tracks do not open a permanent panel; only explicitly opened old arrangements migrate',()=>{
 const closed=initialLayoutPreferences(null,true,{sequence2d:true});
 for(const value of Object.values(closed.arrangements))assert.deepEqual(dockVisibility(value),{editorOpen:false,tracksVisible:false,containerOpen:false});
 const saved={layout:'studio',arrangements:{studio:{dockOpen:true},immersive:{dockOpen:false}}};
 const migrated=initialLayoutPreferences(saved,true,{sequence2d:true});assert.equal(migrated.arrangements.studio.tracksOpen,true);assert.equal(migrated.arrangements.immersive.tracksOpen,false);
 assert.equal(initialLayoutPreferences(saved,true,{sequence2d:false}).arrangements.studio.tracksOpen,false);
 const explicit=initialLayoutPreferences({arrangements:{studio:{dockOpen:true,tracksOpen:false},immersive:{tracksOpen:true}}},true,{sequence2d:true});
 assert.equal(explicit.arrangements.studio.tracksOpen,false);assert.equal(explicit.arrangements.immersive.tracksOpen,true);
});
test('tracks preferences remain local and merge without changing editor ownership',()=>{
 const original={dockOpen:true,tracksOpen:false,dockHeight:37};const next=mergeArrangement(original,{tracksOpen:true});
 assert.deepEqual(next,{dockOpen:true,tracksOpen:true,dockHeight:37});assert.equal(original.tracksOpen,false);
 assert.deepEqual(splitPresentation({tracksOpen:true,center:100}),[{tracksOpen:true},{center:100}]);
 assert.equal(mergeArrangement(original,{tracksOpen:'true'}).tracksOpen,false);
});
test('actual App tracks handler never submits view events or clears protected editor drafts',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('  function toggleTracks(){'),source.indexOf('  const setPropertiesOpen',source.indexOf('  function toggleTracks(){')));
 assert.ok(body.includes('function toggleTracks()'));
 let current={dockOpen:true,tracksOpen:false},writes=0;
 const handler=lost=>new Function('graphicsLost','setPresentation',body+';return toggleTracks;')(lost,patch=>{writes++;current=mergeArrangement(current,patch(current));});
 handler(false)();assert.deepEqual(current,{dockOpen:true,tracksOpen:true});handler(false)();assert.deepEqual(current,{dockOpen:true,tracksOpen:false});
 handler(true)();assert.equal(writes,2,'Temporary recovery must not rewrite tracks preference');
 assert.doesNotMatch(body,/action\(|setDockOpen|setKeepDraftDock/);
 assert.match(source,/onDock=\{\(\) => handoffSceneControl\(\(\)=>setDockOpen\(open => !open\)\)\} dockOpen=\{editorDockOpen\}/);
 assert.match(await readFile(new URL('../src/WorkspaceSequenceSurfaces.jsx',import.meta.url),'utf8'),/className="sequence-editor-surface" hidden=\{!editorDockOpen\}/);
 assert.match(await readFile(new URL('../src/WorkspaceSequenceSurfaces.jsx',import.meta.url),'utf8'),/\{tracksVisible && <SequenceTracks/);
 assert.match(source,/className=\{`scene\$\{dockOpen \? " scene-with-dock"/);
 assert.doesNotMatch(source,/action\("view", \{ sequence2d: true \}/);
});
