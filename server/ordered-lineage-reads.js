// Four active reads with at most eight pending/ready results. A slow early file
// does not leave the other readers idle at every four-file boundary.
export async function orderedLineageReads(names,read,consume){
 const pending=new Map();let next=0,active=0,stopped=false;
 function pump(){
  while(!stopped&&active<4&&pending.size<8&&next<names.length){
   const index=next++;active++;
   const task=Promise.resolve().then(()=>read(names[index])).then(value=>({value}),error=>({error})).finally(()=>{active--;pump();});
   pending.set(index,task);
  }
 }
 pump();
 try{
  for(let index=0;index<names.length;index++){
   const outcome=await pending.get(index);pending.delete(index);
   if(Object.hasOwn(outcome,'error'))throw outcome.error;
   consume(names[index],outcome.value);pump();
  }
 }finally{stopped=true;await Promise.all(pending.values());}
}
