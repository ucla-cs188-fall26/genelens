// Fixed retained -e source; DATA parameters are externally root-authorized, not self proof.
import {pathToFileURL} from 'node:url';
let c;
const keys=['schema','ownerPid','nonce','callerPath','pythonExecutable','interpreterPin','prefixPath','prefixPin','planPath','planPin','expectedPlanSha256'];
const emit=value=>{const text=JSON.stringify(value);if(text.length>2048)throw Error('Driver record cap');process.stdout.write(text+'\n');};
const input=Buffer.alloc(68);let used=0,reads=0,ended=false,waiter=null,retired=false;
const refuse=()=>{retired=true;if(waiter){const w=waiter;waiter=null;w.reject(Error('Admission refused'));}};
function pump(){
 try{while(waiter){if(++reads>270)throw Error('Admission read cap');const part=process.stdin.read(1);
  if(part===null){if(ended){if(waiter.phase===80&&used===67){const w=waiter;waiter=null;used=0;w.resolve();}else refuse();}return;}
  if(!Buffer.isBuffer(part)||part.length!==1||used>=67)throw Error('Admission frame');input[used++]=part[0];
  if(used===67){if(input[0]!==33||input[1]!==waiter.phase||input[66]!==10)throw Error('Admission token');for(let i=0;i<64;i++)if(input[i+2]!==c.nonce.charCodeAt(i))throw Error('Admission nonce');if(waiter.phase===78){const w=waiter;waiter=null;used=0;w.resolve();}}
 }}catch{refuse();}
}
process.stdin.on('readable',pump);process.stdin.on('end',()=>{ended=true;pump();});process.stdin.on('error',refuse);
async function admit(phase,pid){
 if(retired||waiter||!Number.isInteger(pid)||pid<1||pid>4294967295)throw Error('Admission owner');
 const ready=Buffer.alloc(77);ready[0]=64;ready[1]=phase;ready[76]=10;for(let i=0;i<64;i++)ready[i+2]=c.nonce.charCodeAt(i);let value=pid;for(let i=75;i>=66;i--){ready[i]=48+value%10;value=Math.floor(value/10);}
 await new Promise((resolve,reject)=>process.stdout.write(ready,error=>error?reject(error):resolve()));
 if(retired)throw Error('Admission retired');
 await new Promise((resolve,reject)=>{waiter={phase,resolve,reject};pump();});
}
try{
 if(typeof process.argv[1]!=='string'||process.argv[1].length>4096)throw Error('Driver data cap');
 c=JSON.parse(process.argv[1]);
 if(!c||Object.keys(c).length!==keys.length||keys.some(k=>!Object.hasOwn(c,k))||c.schema!=='biolens-owned-prefix-driver/1'||!Number.isSafeInteger(c.ownerPid)||c.ownerPid!==process.ppid||!/^[a-f0-9]{64}$/.test(c.nonce)||process.argv[1].length>4096)throw Error('Explicit owned launch required');
 await admit(78,process.pid);
 const {runOwnedPrefix}=await import(pathToFileURL(c.callerPath).href);
 const result=await runOwnedPrefix({pythonExecutable:c.pythonExecutable,interpreterPin:c.interpreterPin,prefixPath:c.prefixPath,prefixPin:c.prefixPin,planPath:c.planPath,planPin:c.planPin,expectedPlanSha256:c.expectedPlanSha256,externalOwner:{admit:()=>true,onSpawn:async pid=>{emit({phase:'PYTHON_SPAWN',pid,nonce:c.nonce});await admit(80,pid);}}});
 emit({phase:'TERMINAL',nonce:c.nonce,status:result.status,exitCode:result.exitCode,pid:result.pid,terminalObserved:result.terminalObserved,childMayBeLive:result.childMayBeLive,cleanupUncertain:result.cleanupUncertain??false,stdoutBytes:result.stdout?.bytes??0,stderrBytes:result.stderr?.bytes??0,planSha256:c.expectedPlanSha256,bootstrapSourceGatePassed:false});
 process.exitCode=result.status==='complete'?0:1;
}catch{
 const nonce=typeof c?.nonce==='string'&&/^[a-f0-9]{64}$/.test(c.nonce)?c.nonce:null;
 emit({phase:'DRIVER_FAILED',nonce,status:'failed',bootstrapSourceGatePassed:false});process.exitCode=1;
}
