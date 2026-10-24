import React,{createContext,useContext,useEffect,useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createScientificDestinationFocus,scientificDestinationPanel} from '../shared/scientific-destination-focus.js';
const Context=createContext(null);
export function ScientificDestinationProvider({request,open,panel,owner,children,destinationPanel=scientificDestinationPanel}){
 const controller=useMemo(()=>createScientificDestinationFocus({destinationPanel}),[destinationPanel]),scope=useMemo(()=>({}),[open,panel,owner]);
 const frame=useMemo(()=>({scope,request,open,panel}),[scope,request,open,panel]),[handoff,setHandoff]=useState(null);
 const effective=handoff?.frame===frame?handoff.request:request;
 const record=useMemo(()=>({frame,effective,reserved:false}),[frame,effective]),committed=useRef(null);
 useInsertionEffect(()=>{committed.current=record;return()=>{if(committed.current===record)committed.current=null;};},[record]);
 const requestOwned=useMemo(()=>function(id,{isCurrent}={}){
  if(committed.current!==record||!frame.open||record.reserved||!destinationPanel(id)||destinationPanel(id)!==frame.panel||typeof isCurrent!=='function')return false;
  record.reserved=true;
  let admitted=false;try{admitted=isCurrent()===true;}catch{}
  if(!admitted||committed.current!==record){record.reserved=false;return false;}
  const next={id,token:{},isCurrent(){
   const current=committed.current;if(current?.frame!==frame||current.effective!==next)return false;
   try{return isCurrent()===true;}catch{return false;}
  }};
  setHandoff({frame,request:next});return true;
 },[record,frame,destinationPanel]);
 useLayoutEffect(()=>controller.begin({request:open?effective:null,scope,panel,document:globalThis.document}),[controller,scope,panel,effective,open]);
 const value=useMemo(()=>({controller,scope,token:effective?.token,id:effective?.id,requestOwned}),[controller,scope,effective,requestOwned]);
 return React.createElement(Context.Provider,{value},children);
}
export function useScientificDestinationContext(){return useContext(Context);}
export function useScientificDestination(id,{ready=true}={}){
 const destination=useContext(Context),fieldRef=useRef(null),headingRef=useRef(null);
 // Parent layout commit admits the request before passive child effects. This
 // also runs when a suspended lazy child finally mounts, without polling.
 useEffect(()=>{destination?.controller.focus(destination.scope,id,fieldRef.current,headingRef.current,{ready});},[destination,id,ready]);
 return {fieldRef,headingRef};
}
