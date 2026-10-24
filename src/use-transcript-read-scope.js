import {useLayoutEffect,useMemo,useRef} from 'react';
import {createTranscriptReadScope} from '../shared/transcript-read-scope.js';

export function useTranscriptReadScope({models,sources,workspaceId,fallback}){
 const proposed=useMemo(()=>createTranscriptReadScope({models,sources,workspaceId,fallback}),[models,sources,workspaceId,fallback]);
 const committed=useRef(null),previous=committed.current;
 const scope=proposed.qualified&&previous?.qualified&&proposed.key===previous.key&&previous.isCurrent()?previous:proposed;
 useLayoutEffect(()=>{committed.current=scope;return()=>{if(committed.current===scope)committed.current=null;};},[scope]);
 return scope;
}
