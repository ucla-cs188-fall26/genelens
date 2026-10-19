// A dialog lifetime is not a cookie lifetime. One instance belongs to the App.
export function createAuthSessionController(request){
 let active=null,last=null,bootstrap=null,phase='uninitialized';
 const read=async()=>{const result=await request('/auth/me');if(!result||!Object.hasOwn(result,'user')||result.user!==null&&(!result.user||typeof result.user!=='object'||typeof result.user.id!=='string'||!result.user.id||typeof result.user.name!=='string'||typeof result.user.guest!=='boolean'))throw new Error('The browser session response is unavailable or malformed.');return result.user;};
 function start(kind,input){
  const token={kind};last=token;phase='pending';
  const handle={accepted:true,token,promise:null};active=handle;
  handle.promise=Promise.resolve().then(async()=>{
   let mutationError=null,expected=null,user,createdGuest=false;
   const mutate=async(action,body)=>{try{const response=await request('/auth/'+action,body);expected=response?.user?.id||null;}catch(error){mutationError=error;}};
   try{
    if(kind==='bootstrap'||kind==='reconcile')user=await read();
    else{await mutate(kind,input);user=await read();}
    if((kind==='bootstrap'||kind==='logout')&&user===null){createdGuest=true;await mutate('guest',{});user=await read();}
    if(expected&&user?.id!==expected&&!mutationError)mutationError=new Error('The verified browser session differs from the requested account. Review the current account before continuing.');
    phase='verified';return {status:'verified',user,mutationError,kind,createdGuest};
   }catch(error){phase='unknown';return {status:'unknown',error,mutationError,kind};}
   finally{if(active===handle)active=null;}
  });return handle;
 }
 return {
  bootstrap(){if(bootstrap)return {...bootstrap,joined:true};if(active)return {accepted:false,reason:'An account request is already pending.'};bootstrap=start('bootstrap');return bootstrap;},
  mutate(kind,input){if(!['guest','login','register','logout'].includes(kind))throw new Error('Unsupported account action.');if(active||phase==='unknown')return {accepted:false,reason:phase==='unknown'?'Verify the browser session before another account change.':'An account request is already pending.'};return start(kind,structuredClone(input??{}));},
  reconcile(){if(active)return {accepted:false,reason:'A session check is already pending.'};return start('reconcile');},
  isCurrent(handle){return last===handle?.token;},
  snapshot(){return {phase,pending:!!active,mutationBlocked:!!active||phase==='unknown'};},
 };
}
