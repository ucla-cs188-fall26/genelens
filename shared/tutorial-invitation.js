const VERSION=1;
export function tutorialInvitationKey(actorId){
 return typeof actorId==='string'&&actorId.trim()?`biolens:tutorial-invitation:v${VERSION}:${encodeURIComponent(actorId)}`:null;
}
export function readTutorialInvitation(storage,actorId){
 const key=tutorialInvitationKey(actorId);if(!key)return {response:null,error:null};
 try{
  const raw=(storage??globalThis.localStorage).getItem(key);if(raw===null)return {response:null,error:null};
  const value=JSON.parse(raw);
  if(value?.version!==VERSION||!['not-now','opened'].includes(value.response))throw Error('Unrecognized invitation preference.');
  return {response:value.response,error:null};
 }catch{return {response:null,error:'Invitation preference could not be restored. Help remains available.'};}
}
export function saveTutorialInvitation(storage,actorId,response){
 const key=tutorialInvitationKey(actorId);
 if(!key||!['not-now','opened'].includes(response))return {saved:false,error:'Invitation response is remembered for this session only. Open Help whenever you want a guide.'};
 try{(storage??globalThis.localStorage).setItem(key,JSON.stringify({version:VERSION,response}));return {saved:true,error:null};}
 catch{return {saved:false,error:'Invitation response is remembered for this session only. Open Help whenever you want a guide.'};}
}
