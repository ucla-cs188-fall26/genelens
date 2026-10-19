import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';import {transcriptContext} from '../shared/transcript-consequences.js';import {captureStructureQuery} from '../shared/structure-observation.js';
const text=await readFile(new URL('../src/AlphaFoldPanel.jsx',import.meta.url),'utf8'),callback=text.slice(text.indexOf('  async function retrieve(){'),text.indexOf('  const availableMap='));
function mountedCallback({readOnly=false,mutationsAllowed=true,permission=()=>true,api}={}){
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'declared',start:0,sequence:'ATGAAA',tracks:[]}}),work={id:'original-owner',state,events:[],revision:0},context=transcriptContext(state,{id:'declared',genome:'custom',chrom:'declared',strand:'+',exons:[{start:0,end:6}],cdsStart:0,cdsEnd:6}),saved=[],errors=[],maps=[];
 const env={readOnly,loading:false,mutationsAllowed,capturePermission:()=>permission,epoch:{current:0},work,context,alignment:null,captureStructureQuery,setObservationStatus(){},setLoading(){},record:{entryId:'entry',accession:'Q8N158'},workspaceId:work.id,api,onEvidence:item=>saved.push(['evidence',item]),onCorrespondence:item=>saved.push(['correspondence',item]),setCoordinateMap:item=>maps.push(item),onError:message=>errors.push(message)};
 return {invoke:Function(...Object.keys(env),callback+';return retrieve;')(...Object.values(env)),env,saved,errors,maps};
}
test('actual inspection callback captures A before await and stores original query, not edited B',async()=>{
 let release;const waiting=new Promise(resolve=>release=resolve),calls=[],f=mountedCallback({api:async(path,input)=>{calls.push({path,input});return path.endsWith('/structure-evidence')?waiting:{id:'stored-local-observation'};}});
 const pending=f.invoke();f.env.work.state=applyAction(f.env.work.state,{id:'B',type:'edit',payload:{start:3,end:6,sequence:'CCC'}});release({coordinateMap:{chains:[]},evidence:{id:'artifact-A',coordinateMapHash:'hash-A'}});await pending;
 assert.equal(calls.length,2);assert.equal(calls[1].input.query.invocation.context.sequence,'ATGAAA');assert.equal(calls[1].input.query.input.protein,'MK');assert.equal(calls[1].input.evidenceId,'artifact-A');assert.equal(f.saved.length,2);assert.deepEqual(f.errors,[]);
});
test('actual correspondence route uses workspace authorization which rejects invited viewer POST',async()=>{
 const server=await readFile(new URL('../server/index.js',import.meta.url),'utf8'),body=server.slice(server.indexOf('function workspace(req) {'),server.indexOf('async function issueSession'));
 const routes=await readFile(new URL('../server/structure-routes.js',import.meta.url),'utf8');assert.match(routes,/app\.post\('\/api\/workspaces\/:id\/structure-correspondences',authorize,limited,async\(req,res\)=>\{const w=workspace\(req\)/);assert.match(server,/installStructureRoutes\(app,\{authorize,limited,workspace,/);
 const work={id:'owned',owner:'owner',members:['owner','viewer'],roles:{viewer:'viewer'}},workspace=Function('db',body+';return workspace;')({workspaces:{owned:work}}),req={params:{id:'owned'},auth:{userId:'viewer'},path:'/api/workspaces/owned/structure-correspondences',method:'POST'};
 assert.throws(()=>workspace(req),error=>error.status===403);assert.equal(workspace({...req,method:'GET'}),work);assert.equal(workspace({...req,auth:{userId:'owner'}}),work);assert.throws(()=>workspace({...req,auth:{userId:'stranger'}}),error=>error.status===404);
});
test('actual historical/viewer/revoked callbacks do not save workspace observations',async()=>{
 const calls=[],api=async(path,input)=>{calls.push({path,input});return {coordinateMap:{chains:[]}};};
 const historical=mountedCallback({readOnly:true,api});await historical.invoke();assert.equal(calls.length,0);
 const viewer=mountedCallback({mutationsAllowed:false,api});await viewer.invoke();assert.equal(calls.length,1);assert.equal(calls[0].input,undefined);assert.match(calls[0].path,/\/alphafold\/database/);assert.deepEqual(viewer.saved,[]);
 const revoked=mountedCallback({permission:()=>false,api});await revoked.invoke();assert.equal(calls.length,2);assert.equal(calls[1].input,undefined);assert.deepEqual(revoked.saved,[]);
});
