import {useLayoutEffect,useState} from 'react';
import {createReferenceStreamOpenGate} from './reference-stream-open-control.js';
export default function ReferenceStreamNote({visible,disabled,control,failed=false,retry}){
 const [gate,setGate]=useState(null);
 useLayoutEffect(()=>{if(!visible||!control)return;const own=createReferenceStreamOpenGate(control);setGate(own);return()=>{own?.retire();};},[visible,control]);
 if(!visible)return null;
 return <div className="stream-note">Browsing a streamed reference region.{" "}<button disabled={disabled||!failed&&(!gate||!control)} title={failed?'Reference action unavailable. Retry opening the region.':!control?'Preparing reference action.':undefined} onClick={failed?retry:gate?.invoke}>{failed?'Retry opening this region':'Open this region for editing'}</button></div>;
}
