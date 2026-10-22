import React,{createContext,useContext,useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import {createScientificDestinationFocus,scientificDestinationPanel} from '../shared/scientific-destination-focus.js';
const Context=createContext(null);
export function ScientificDestinationProvider({request,open,panel,owner,children,destinationPanel=scientificDestinationPanel}){
 const controller=useMemo(()=>createScientificDestinationFocus({destinationPanel}),[destinationPanel]),scope=useMemo(()=>({}),[open,panel,owner]);
 useLayoutEffect(()=>controller.begin({request:open?request:null,scope,panel,document:globalThis.document}),[controller,scope,panel,request,open]);
 const value=useMemo(()=>({controller,scope,token:request?.token,id:request?.id}),[controller,scope,request?.token,request?.id]);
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
