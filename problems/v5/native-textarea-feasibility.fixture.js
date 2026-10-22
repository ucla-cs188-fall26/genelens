import React,{useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';

const DNA='ACGT'.repeat(25000),MAX_RECORDS=32;
window.mountTextareaDiagnostic=mode=>{
 if(!['bounded','full'].includes(mode)||window.textareaDiagnostic)throw Error('Invalid or duplicate diagnostic mount');
 const original=mode==='full'?DNA:DNA.slice(0,200);
 const evidence={schema:'biolens-native-textarea-diagnostic/1',mode,originalLength:original.length,records:[],commits:[],dropped:0};
 window.textareaDiagnostic=evidence;
 function Fixture(){
  const [value,setValue]=useState(original),node=useRef(null),pending=useRef(null),commit=useRef(0);
  useLayoutEffect(()=>{
   const input=node.current;
   const before=event=>{
    pending.current={trusted:event.isTrusted,type:event.inputType,cancelable:event.cancelable,time:performance.now(),value:input.value,start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection,targetRangeCount:typeof event.getTargetRanges==='function'?event.getTargetRanges().length:null};
   };
   const after=event=>{
    if(evidence.records.length>=MAX_RECORDS){evidence.dropped++;pending.current=null;return;}
    evidence.records.push({before:pending.current,input:{trusted:event.isTrusted,type:event.inputType,time:performance.now(),value:input.value,start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection}});
    pending.current=null;
   };
   input.addEventListener('beforeinput',before);input.addEventListener('input',after);
   return()=>{input.removeEventListener('beforeinput',before);input.removeEventListener('input',after);pending.current=null;};
  },[]);
  useLayoutEffect(()=>{
   commit.current++;
   if(evidence.commits.length<MAX_RECORDS)evidence.commits.push({number:commit.current,time:performance.now(),length:value.length,inputCount:evidence.records.length});
   else evidence.dropped++;
  },[value]);
  return React.createElement('main',null,
   React.createElement('h1',null,`${mode}: synthetic controlled native textarea`),
   React.createElement('p',null,'Diagnostic fixture only. No workspace, journal, provider or scientific action.'),
   React.createElement('button',{onClick:()=>setValue(original)},'Reset synthetic sequence'),
   React.createElement('label',null,`${original.length} synthetic DNA bases`,
    React.createElement('textarea',{ref:node,'aria-label':'Synthetic native DNA',value,onChange:event=>setValue(event.target.value),spellCheck:false,autoComplete:'off',autoCorrect:'off',autoCapitalize:'off',style:{font:'13px/1.5 monospace',letterSpacing:'2px',height:'44px',width:'100%',resize:'vertical',padding:'5px',overflowWrap:'anywhere'}})),
   React.createElement('output',{'aria-label':'Controlled value length'},String(value.length)));
 }
 createRoot(document.getElementById('fixture')).render(React.createElement(Fixture));
};
