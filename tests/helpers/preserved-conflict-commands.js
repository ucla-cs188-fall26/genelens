import {createWorkspaceRevisionCommands} from '../../src/workspace-revision-commands.js';
import {initialState,applyAction} from '../../shared/model.js';
import {createSelectionIntent} from '../../shared/selection-intent.js';
import {createModalSession} from '../../shared/modal-session.js';

/** Actual producer/model/selection/modal owners; controlled HTTP and outer UI owner. */
export async function preservedConflictCommands(run){
 const initial=initialState(),load={id:'load',userId:'actor',type:'load',revision:1,payload:{genome:'custom',chrom:'SIMULATED',source:'SIMULATED',start:1000,sequence:'AACCGGTTAACC'}},conflict={id:'conflict',status:'open',parentRevision:0,operationId:'original-edit',actor:'original-actor',payload:{start:0,end:1,sequence:'TT'}},workRef={current:{id:'A',owner:'actor',initial,state:applyAction(initial,load),events:[load],revision:1,conflicts:[conflict]}},selectionIntent=createSelectionIntent(),exactSelectionScope={},modal=createModalSession('actor:A'),statusIdentity={current:{workspaceId:'A',userId:'actor'}},loadGeneration={current:1},history={current:{historyIndex:null}},calls=[],accepted=[],failures=[];
 const f={workRef,conflict,selectionIntent,exactSelectionScope,modal,statusIdentity,loadGeneration,history,calls,accepted,failures,interaction:true,range:{start:2,end:5},wait:null,error:null};
 f.canonical=event=>{const current=workRef.current,next={...event,userId:event.userId??'actor',revision:current.revision+1};workRef.current={...current,state:applyAction(current.state,next),events:[...current.events,next],revision:next.revision};return next;};
 f.commands=(options={})=>createWorkspaceRevisionCommands({work:workRef.current,user:{id:'actor'},state:workRef.current.state,range:f.range,historyIndex:null,readOnlyProject:false,bookmarkNameIntent:{current:0},workRef,statusIdentity,loadGeneration,committedDraftAcceptance:history,navigationPreviewRef:{current:null},captureModalSession:modal.capture,isCurrentModalSession:modal.isCurrent,selectionIntent,exactSelectionScope,isCurrentInteraction:()=>f.interaction,accept:value=>accepted.push(value),fail:reason=>failures.push(reason),...options});
 const previous=globalThis.fetch;globalThis.fetch=async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});if(f.wait)await f.wait;if(f.error)throw f.error;return new Response(JSON.stringify({workspace:workRef.current}),{status:200});};
 try{return await run(f);}finally{globalThis.fetch=previous;}
}
