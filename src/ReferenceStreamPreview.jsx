import React,{useLayoutEffect,useRef} from 'react';

// The preview constructor owns the exact reference loan and admitted text.
// React, including a suspended/alternate child, receives only an opaque port.
// Its attachment cleanup must clear both actual DOM aliases before its loan ACK.
export default function ReferenceStreamPreview({control,unavailable}){
 const label=useRef(null),textarea=useRef(null);
 useLayoutEffect(()=>{
  if(!control||!label.current||!textarea.current)return;
  return control.attach(label.current,textarea.current);
 },[control]);
 if(!control)return <small>{unavailable}</small>;
 return <><label ref={label} htmlFor="visible-reference-dna"/>
  <textarea ref={textarea} id="visible-reference-dna" aria-label="Visible reference DNA" readOnly rows={2}/></>;
}
