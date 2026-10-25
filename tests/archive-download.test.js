import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {serializeProjectArchive} from '../shared/archive-download.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {initialState} from '../shared/model.js';
import {prepareWorkspaceArchiveBundle} from '../src/workspace-export-artifacts.js';

test('archive physical download is exact compact UTF8 JSON with integrity and nonASCII intact',async()=>{
 const state=initialState(),work={id:'download-fixture',state,initial:state,events:[],revision:0,name:'Declared fixture — 日本語'};
 const bundle=await createProjectArchive(work),text=serializeProjectArchive(bundle);
 assert.equal(text,JSON.stringify(bundle));assert.ok(Buffer.byteLength(text)<32_000_000);
 const imported=JSON.parse(text);await verifyProjectArchive(imported);assert.deepEqual(imported,bundle);
 assert.throws(()=>serializeProjectArchive({values:Array.from({length:33},()=> '日'.repeat(330000))}),/32 MB UTF8/);
});

test('production export callback downloads serializer bytes rather than pretty-printing or retargeting captured workspace',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),start=source.indexOf('  async function exportWorkspaceArchive() {'),end=source.indexOf('  async function searchGenome(',start),body=source.slice(start,end);
 assert.ok(start>=0&&end>start);assert.match(source,/import \{serializeProjectArchive\} from "\.\.\/shared\/archive-download\.js"/);
 const state=initialState(),work={id:'original-export-owner',state,initial:state,events:[],revision:0},downloads=[],errors=[];let serializerCalls=0;
 const commandSession={},environment={work,state,authIdentity:{current:commandSession},commandSession,isCommandOwnerCurrent:()=>true,workRef:{current:work},automaticPublisher:null,evidenceProjection:null,wideTrackView:false,matchingOverview:null,historyIndex:null,localDraft:null,captureAutomaticEvidence:()=>({}),api:async path=>{assert.equal(path,'/workspaces/original-export-owner/structure-evidence');return [];},prepareWorkspaceArchiveBundle,createProjectArchive,serializeProjectArchive:bundle=>{serializerCalls++;return serializeProjectArchive(bundle);},download:(...args)=>downloads.push(args),setNotice:()=>{},fail:error=>errors.push(error)};
 await Function(...Object.keys(environment),`${body}; return exportWorkspaceArchive();`)(...Object.values(environment));
 assert.deepEqual(errors,[]);assert.equal(serializerCalls,1);assert.equal(downloads.length,1);assert.equal(downloads[0][0],'biolens-workspace.json');
 const physical=downloads[0][1];assert.equal(physical,JSON.stringify(JSON.parse(physical)));assert.equal(JSON.parse(physical).workspace.id,work.id);await verifyProjectArchive(JSON.parse(physical));
});
