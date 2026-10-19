import crypto from 'node:crypto';

const colors=['#66dfb1','#ad9cfa','#f6b96b','#6bbdf7'];
const failure=(message,status)=>Object.assign(new Error(message),{status});
function currentSession(auth,token,now){const entry=token&&auth.sessions[token];return entry&&entry.expires>now&&auth.users[entry.userId]?{...entry,token,user:auth.users[entry.userId]}:null;}
function userRecord(auth,id,name,guest){return {id,name:name.slice(0,60),color:colors[Object.keys(auth.users).length%colors.length],guest};}
function issue(auth,user,token,now,revokedTokens=[]){
 const sessions={...auth.sessions};for(const revoked of revokedTokens)delete sessions[revoked];sessions[token]={userId:user.id,expires:now+30*86400000};
 return {users:{...auth.users,[user.id]:user},sessions,value:{user,token,revokedTokens}};
}

/** Auth builders touch detached snapshots only. Cookies/peers belong to routes. */
export function createAuthSessionService({transactAuth,randomId=()=>crypto.randomUUID(),randomToken=()=>crypto.randomBytes(32).toString('hex')}){
 return {
  guest(requestToken){const id=randomId(),token=randomToken();return transactAuth((auth,{now})=>{
   const existing=currentSession(auth,requestToken,now);
   if(existing)return {...auth,value:{user:existing.user,token:null,revokedTokens:[]}};
   return issue(auth,userRecord(auth,id,'Researcher '+(Object.keys(auth.users).length+1),true),token,now);
  });},
  register(requestToken,{name,email,passwordHash}){const id=randomId(),token=randomToken();return transactAuth((auth,{now})=>{
   if(Object.values(auth.users).some(user=>user.email===email))throw failure('An account with this email already exists.',409);
   const existing=currentSession(auth,requestToken,now),guest=existing?.user.guest?existing.user:null;
   const user={...(guest||userRecord(auth,id,name,false)),name,guest:false,email,passwordHash};
   // Registration upgrades the same guest identity, but old guest bearer tokens
   // must not become registered-account credentials. Other devices/users stay.
   const revoked=guest?Object.entries(auth.sessions).filter(([,entry])=>entry.userId===guest.id).map(([key])=>key):[];
   return issue(auth,user,token,now,revoked);
  });},
  login(verified){const token=randomToken();return transactAuth((auth,{now})=>{
   const user=auth.users[verified.id];
   if(!user||user.email!==verified.email||user.passwordHash!==verified.passwordHash)throw failure('The account changed. Sign in again.',401);
   return issue(auth,user,token,now);
  });},
  logout(requestToken){return transactAuth((auth,{now})=>{
   const existing=currentSession(auth,requestToken,now);
   if(!existing)return {...auth,value:{user:null,token:null,revokedTokens:[]}};
   const sessions={...auth.sessions};delete sessions[existing.token];
   return {users:auth.users,sessions,value:{user:null,token:null,revokedTokens:[existing.token]}};
  });},
 };
}
