import assert from 'node:assert/strict';
import {initialState,applyAction} from '../../shared/model.js';
import {inputHash} from '../../shared/analysis-run.js';
import {prepareGenerationSubmission,saveGenerationSubmission,readGenerationSubmissions} from '../../shared/generation-submission.js';
export async function generationHistoryFixture(status='completed'){
 const entries=new Map(),storage={getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,value)},identity={userId:'history-actor',workspaceId:'history-work'};
 const original=applyAction(initialState(),{id:'original-A',type:'load',payload:{genome:'custom',chrom:'original-A',start:100,sequence:'ACGTACGT'}}),input={modelId:'original-model',function:'original immutable objective',maxTokens:100,temperature:0};
 const preparation=await prepareGenerationSubmission({...identity,state:original,input,authorization:{trigger:'user'},storage});await saveGenerationSubmission(preparation,storage);await saveGenerationSubmission({...preparation,status:'dispatched'},storage);
 const record=readGenerationSubmissions(identity,storage)[0],snapshot={id:record.manifest.id,userId:identity.userId,workspaceId:identity.workspaceId,action:'generation',provider:'local-generation',input,inputHash:await inputHash(input),status,updatedAt:1,...(status==='completed'?{output:{sequence:'TTAACC'}}:{error:'Original '+status,output:{status,error:'Original '+status}})},calls=[];
 const request=async(url,body)=>{calls.push({url,body});assert.equal(body,undefined,'Inspection may only GET');return structuredClone(snapshot);};
 return {entries,storage,identity,original,input,record,snapshot,calls,request};
}
