import React,{useState} from 'react';
import {numericSketchPayload} from '../shared/numeric-sketch.js';

export default function NumericSketchTools({state,view,range,strand,shape,color,readOnly,onCreate,onError}){
 const [text,setText]=useState('-1, 0; 1, 0'),[saving,setSaving]=useState(false),[message,setMessage]=useState('');
 const blocked=readOnly||state.browsingReference;
 const create=async event=>{event.preventDefault();if(blocked||saving)return;try{
  const detail={point:[0,0,0]};document.querySelector('.scene canvas')?.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));
  const payload=numericSketchPayload({state,view,range,strand,shape,color,text,camera:detail.snapshot});setSaving(true);await onCreate(payload);setMessage('Sketch created');
 }catch(error){setMessage(error.message);onError?.(error.message);}finally{setSaving(false);}};
 return <details><summary>Create sketch without dragging</summary><form aria-label="Numeric locus sketch" onSubmit={create}>
  <label>Points <textarea aria-label="Locus sketch points" rows={3} value={text} disabled={blocked||saving} onChange={event=>setText(event.target.value)}/></label>
  <small>Local scene x,y pairs separated by semicolons or new lines. Points stay on the current camera-facing plane at the selected working interval. Rectangle, ellipse and arrow use the first and last points.</small>
  <button type="submit" disabled={blocked||saving}>{saving?'Creating sketch…':'Create locus sketch'}</button>{state.browsingReference&&<small role="status">Open this reference region as a working construct before creating a locus sketch.</small>}{message&&<small role="status">{message}</small>}
 </form></details>;
}
