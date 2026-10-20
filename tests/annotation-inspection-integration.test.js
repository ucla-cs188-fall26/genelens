import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('annotation inspector integration uses raw document provenance and explicit annotation producers',async()=>{
 const read=name=>readFile(new URL('../src/'+name,import.meta.url),'utf8');
 const app=await read('App.jsx');
 assert.match(app,/inspectionDocument=useMemo\(\(\)=>work\?\(historyIndex===null\?work.state:replay\(work.initial,work.events,historyIndex\)\)/);
 assert.match(app,/documentState:inspectionDocument/);
 const manager=await read('workspace-annotation-manager-commands.js');
 assert.match(app,/createAnnotationManagerCommands\(\{workspaceId:work.id,userId:user.id,historyIndex,documentState:inspectionDocument/);
 assert.match(manager,/markAnnotationInspection\(annotation,workspaceId\)/);
 assert.match(manager,/resolveAnnotationInspection\(marked,\{workspaceId,documentState:doc\}\)/);
 const surfaces=await read('WorkspaceSequenceSurfaces.jsx');
 assert.match(surfaces,/workspaceId=\{workspaceId\} state=\{state\} view=\{shownView\} data=\{trackData\} onSelect=\{onSelectFeature\}/);
 assert.match(app,/onSelectFeature=\{evidenceRecordCommands\.select\}/);
 assert.match(app,/createEvidenceRecordCommands\(\{work,user,historyIndex,documentState:inspectionDocument/);
 const evidenceCommands=await read('workspace-evidence-record-commands.js');assert.match(evidenceCommands,/\(scene\?sceneSelectFeature:selectFeature\)\(feature\)/);
 const dock=app.match(/<WorkspaceSequenceDock\b[^\n]+/)?.[0];assert.ok(dock);
 for(const prop of [/state=\{state\}/,/range=\{range\}/,/workspaceId=\{work.id\}/,/editorState=\{dockEditorState\}/])assert.match(dock,prop);
 assert.match(app,/const dockEditorState=inspectionDocument;/);
 const scene=await read('SceneAnnotations.jsx'),tracks=await read('SequenceTracks.jsx'),genome=(await read('GenomeScene.jsx'))+(await read('SceneChromosomeRenderers.jsx'))+(await read('SceneMolecularRenderers.jsx'));
 assert.match(scene,/markAnnotationInspection\(annotation,workspaceId\)/);assert.match(tracks,/markAnnotationInspection\(a,workspaceId\)/);
 assert.equal((genome.match(/markAnnotationInspection\(/g)||[]).length,3);
 assert.equal((genome.match(/<ReferenceHighlightMarks workspaceId=\{workspaceId\}/g)||[]).length,2);
 // Temporary reference selection remains an ordinary local feature, not saved.
 assert.match(app,/setSelected\(\{kind:"Reference selection"/);
});
