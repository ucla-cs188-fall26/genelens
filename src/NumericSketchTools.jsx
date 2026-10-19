import React,{useState,useRef,useLayoutEffect} from 'react';
import {numericSketchPayload} from '../shared/numeric-sketch.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';

export default function NumericSketchTools({state,view,range,strand,shape,color,readOnly,workspaceId,userId,historyIndex=null,onCreate,onError}){
 const [text,setText]=useState('-1, 0; 1, 0'),[saving,setSaving]=useState(false),[message,setMessage]=useState(''),[,refreshPending]=useState(0);
 const blocked=readOnly||state.browsingReference;
 const owner=useRef(null),mounted=useRef(false),pending=useRef(null),inputGeneration=useRef(0);
 const context=[workspaceId,userId,historyIndex,blocked,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id,declaredSourceVersion(state),range.start,range.end,strand,shape,color];
 if(!owner.current||context.some((value,index)=>!Object.is(value,owner.current.context[index])))owner.current={context};
 const token=owner.current,owns=()=>mounted.current&&owner.current===token;
 const recipe=[workspaceId,userId,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id,declaredSourceVersion(state),range.start,range.end,strand,shape,color,text,inputGeneration.current];
 const samePendingRecipe=()=>pending.current?.recipe.every((value,index)=>Object.is(value,recipe[index]))===true;
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useLayoutEffect(()=>{setSaving(false);setMessage('');},[token]);
 const create=async event=>{event.preventDefault();if(!owns()||blocked||pending.current?.owner===token||samePendingRecipe())return;const request={owner:token,input:inputGeneration.current,recipe};pending.current=request;try{
  const detail={point:[0,0,0]};document.querySelector('.scene canvas')?.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));
  const payload=numericSketchPayload({state,view,range,strand,shape,color,text,camera:detail.snapshot});setSaving(true);await onCreate(payload);if(owns()&&inputGeneration.current===request.input)setMessage('Sketch created');
 }catch(error){if(owns()&&inputGeneration.current===request.input){setMessage(error.message);onError?.(error.message);}}finally{if(pending.current===request){pending.current=null;if(mounted.current)refreshPending(value=>value+1);}if(owns())setSaving(false);}};
 return <details><summary>Create sketch without dragging</summary><form aria-label="Numeric locus sketch" onSubmit={create}>
  <label>Points <textarea aria-label="Locus sketch points" rows={3} value={text} disabled={blocked||saving} onChange={event=>{if(!owns()||blocked||pending.current?.owner===token)return;inputGeneration.current++;setText(event.target.value);setMessage('');}}/></label>
  <small>Local scene x,y pairs separated by semicolons or new lines. Points stay on the current camera-facing plane at the selected working interval. Rectangle, ellipse and arrow use the first and last points.</small>
  <button type="submit" disabled={blocked||saving||samePendingRecipe()}>{saving?'Creating sketch…':'Create locus sketch'}</button>{state.browsingReference&&<small role="status">Open this reference region as a working construct before creating a locus sketch.</small>}{message&&<small role="status">{message}</small>}
 </form></details>;
}
