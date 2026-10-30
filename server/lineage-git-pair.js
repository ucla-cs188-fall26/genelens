import path from 'node:path';

// The combined lookup is an optimization only. Any failed/ambiguous combined
// reply falls back to the original ordered commands, including partial failure.
export async function readLineageGitPair(root,git,inputs,mark=()=>{}){
 let revision=null,sourceDirty=null;
 try{
  let gitRoot,head;
  try{
   const reply=await git('rev-parse','--show-toplevel','--verify','HEAD');
   const boundary=reply.lastIndexOf('\n');
   if(boundary<0)throw Error('Incomplete combined Git reply');
   gitRoot=reply.slice(0,boundary).trim();
   head=reply.slice(boundary+1);
   if(!gitRoot||!head||head.includes('\r'))throw Error('Incomplete combined Git reply');
  }catch{
   gitRoot=await git('rev-parse','--show-toplevel');
  }
  mark('git-root-end');
  if(path.resolve(gitRoot).toLowerCase()===path.resolve(root).toLowerCase()){
   revision=head??await git('rev-parse','HEAD');
   mark('git-head-end');
   sourceDirty=Boolean(await git('status','--porcelain','--',...inputs.roots,...inputs.files));
   mark('git-status-end');
  }
 }catch{}
 return {revision,sourceDirty};
}
