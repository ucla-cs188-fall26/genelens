import {useMemo,useRef,useState,useLayoutEffect} from 'react';
import {mayOfferTutorial,readTutorialProfile} from '../shared/adaptive-tutorial.js';
import {readTutorialInvitation,saveTutorialInvitation} from '../shared/tutorial-invitation.js';
import {useActivityActor,activityActorCurrent} from './use-activity-actor.js';

// Invitation metadata only. The existing guide owns goals, progress and setup.
export function useTutorialInvitation({actorId,sessionOwner,firstVisit=false,isCurrent,dialogOpen=false,inputActive=false,gestureActive=false,composing=false,onStart,storage}){
 const actor=useActivityActor(actorId),owner=useMemo(()=>({}),[actorId,actor.epoch,sessionOwner,storage]);
 const committed=useRef(null),inFlight=useRef(null),acknowledged=useRef(null),[state,setState]=useState(null);
 useLayoutEffect(()=>{
  const profile=readTutorialProfile(storage,actorId),invitation=readTutorialInvitation(storage,actorId);
  setState(value=>value?.owner===owner?{...value,profile:profile.profile,profileError:profile.error}:{owner,profile:profile.profile,profileError:profile.error,response:invitation.response,notice:invitation.error,pending:false});
 // The existing manual Help can save a profile while a dialog owns focus.
 // Re-read its real profile, without clearing a session-only invitation reply.
 },[owner,actorId,storage,dialogOpen]);
 useLayoutEffect(()=>{
  const value={owner,firstVisit,isCurrent,dialogOpen,inputActive,gestureActive,composing,onStart};committed.current=value;
  return()=>{if(committed.current===value)committed.current=null;};
 });
 const owns=()=>{
  try{return committed.current?.owner===owner&&sessionOwner!=null&&activityActorCurrent(actorId,actor.epoch)&&committed.current.isCurrent?.()===true;}catch{return false;}
 };
 function eligible(){
  if(!owns()||acknowledged.current===owner||state?.owner!==owner||state.profileError||state.response)return false;
  const current=committed.current;
  return mayOfferTutorial({existingUser:current.firstVisit!==true,profile:state.profile,...current});
 }
 function admit(){
  if(!eligible()||inFlight.current===owner)return false;
  // Manual Help can create a profile after invitation mount. Never override it.
  const profile=readTutorialProfile(storage,actorId),invitation=readTutorialInvitation(storage,actorId);
  return !profile.error&&!profile.profile&&!invitation.response;
 }
 function acknowledge(response){
  if(!owns()||acknowledged.current===owner)return;
  // Session-only dismissal is still a real acknowledgement even when writes
  // fail. Retained callbacks must not depend on a successful storage roundtrip.
  acknowledged.current=owner;
  const saved=saveTutorialInvitation(storage,actorId,response);
  setState(value=>value?.owner===owner?{...value,response,notice:saved.error,pending:false}:value);
 }
 const dismiss=()=>{if(admit())acknowledge('not-now');};
 async function start(){
  if(!admit())return;
  inFlight.current=owner;setState(value=>value?.owner===owner?{...value,pending:true,notice:null}:value);
  try{
   const callback=committed.current.onStart;
   if(typeof callback!=='function')throw Error('The guide is unavailable here. Open Help to try again.');
   await callback();
   if(owns())acknowledge('opened');
  }catch(error){if(owns())setState(value=>value?.owner===owner?{...value,pending:false,notice:error?.message||'The guide could not be opened. Help remains available.'}:value);}
  finally{if(inFlight.current===owner)inFlight.current=null;}
 }
 // Render current props; command admission alone reads the committed snapshot.
 // A props-only barrier change must not leave an offer one commit behind.
 let offered=false;
 try{offered=actor.available&&sessionOwner!=null&&isCurrent?.()===true&&state?.owner===owner&&!state.profileError&&!state.response&&mayOfferTutorial({existingUser:firstVisit!==true,profile:state.profile,inputActive,gestureActive,composing,dialogOpen});}catch{}
 return {offered,pending:state?.owner===owner&&state.pending===true,notice:owns()&&state?.owner===owner?state.notice:null,start,dismiss};
}
