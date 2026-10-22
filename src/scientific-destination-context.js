import React,{createContext,useContext,useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import {createScientificDestinationFocus} from '../shared/scientific-destination-focus.js';
const Context=createContext(null);
export function ScientificDestinationProvider({request,open,panel,owner,children}){
 const controller=useMemo(()=>createScientificDestinationFocus(),[]),scope=useMemo(()=>({}),[open,panel,owner]);
 useLayoutEffect(()=>controller.begin({request:open?request:null,scope,panel,document:globalThis.document}),[controller,scope,panel,request,open]);
 const value=useMemo(()=>({controller,scope,token:request?.token}),[controller,scope,request?.token]);
 return React.createElement(Context.Provider,{value},children);
}
export function useScientificDestination(id){
 const destination=useContext(Context),fieldRef=useRef(null),headingRef=useRef(null);
 // Parent layout commit admits the request before passive child effects. This
 // also runs when a suspended lazy child finally mounts, without polling.
 useEffect(()=>{destination?.controller.focus(destination.scope,id,fieldRef.current,headingRef.current);},[destination,id]);
 return {fieldRef,headingRef};
}
