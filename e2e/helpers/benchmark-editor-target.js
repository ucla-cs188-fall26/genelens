import {reverseComplement} from '../../shared/model.js';
import {declaredSourceVersion} from '../../shared/local-layer-state.js';

export function benchmarkPreEditIdentity(state){
 const priorRevision=state.sequenceRevision?.id;
 if(!(typeof priorRevision==='string'&&priorRevision.length>0||typeof priorRevision==='number'&&Number.isFinite(priorRevision)))throw Error('Missing authoritative pre-edit sequence revision');
 return {priorRevision,expectedSourceVersion:declaredSourceVersion(state)??null};
}

/** Independent of the resulting edit: bind native selection to the displayed
 * public canonical heading, then verify its text against the original source. */
export function benchmarkEditorReplacement(state,display){
 const bounds=String(display.bounds).match(/^([\d,]+)[–-]([\d,]+)/),orientation=String(display.label).match(/([+-]) strand/);
 if(!bounds||!orientation)throw Error('Missing exact editor bounds or strand');
 const low=Number(bounds[1].replaceAll(',',''))-1-state.start,high=Number(bounds[2].replaceAll(',',''))-state.start,strand=orientation[1];
 if(!Number.isInteger(low)||!Number.isInteger(high)||low<0||high>state.sequence.length||high<=low)throw Error('Editor bounds outside declared source');
 const visible=state.sequence.slice(low,high),expectedVisible=strand==='-'?reverseComplement(visible):visible;
 if(display.value!==expectedVisible)throw Error('Editor window does not match authoritative source');
 const a=display.selectionStart,b=display.selectionEnd;
 if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b!==a+1||b>display.value.length)throw Error('Benchmark requires one exact native selected base');
 const start=strand==='-'?high-b:low+a,end=start+1,displayReplacement=display.value[a]==='A'?'T':'A',sequence=strand==='-'?reverseComplement(displayReplacement):displayReplacement;
 return {start,end,sequence,strand,displayReplacement,expectedSequence:state.sequence.slice(0,start)+sequence+state.sequence.slice(end),displayBounds:{start:low,end:high},nativeSelection:{start:a,end:b}};
}
