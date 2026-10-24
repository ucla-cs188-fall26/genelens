import {isModalReturnFocus} from './modal-return-focus.js';
const panels=Object.freeze({'models.pretrained':'training','models.train':'training','models.generate':'training','protein.existing':'alphafold','protein.similarity':'alphafold','protein.predict':'alphafold'});
export function scientificDestinationPanel(id){return panels[id]||null;}
/** One pending focus request, no polling, deferred timers, or scientific actions. */
export function createScientificDestinationFocus({destinationPanel=scientificDestinationPanel}={}){
 let active=null;const consumedTokens=new WeakSet(),tokenScopes=new WeakMap();
 const current=record=>{try{return record.request.isCurrent()===true;}catch{return false;}};
 function retire(record){if(!record)return;if(active===record)active=null;for(const [type,listener]of record.listeners)record.document?.removeEventListener(type,listener,true);record.listeners=[];}
 function begin({request,scope,panel,document}){
  retire(active);
  if(!scope||!request?.token||!['object','function'].includes(typeof request.token)||!destinationPanel(request.id)||destinationPanel(request.id)!==panel||typeof request.isCurrent!=='function'||consumedTokens.has(request.token)||tokenScopes.has(request.token)&&tokenScopes.get(request.token)!==scope)return()=>{};
  const record={request,scope,document,listeners:[],originalFocus:document?.activeElement};
  if(!current(record))return()=>{};
  tokenScopes.set(request.token,scope);
  active=record;
  const interrupt=event=>{if(event.isTrusted!==true)return;if(isModalReturnFocus(document,event)||event.type==='focusin'&&event.target===record.originalFocus)return;consumedTokens.add(record.request.token);retire(record);};
  // In tests and non-DOM renderers there is deliberately no global document.
  if(document?.addEventListener)for(const type of ['pointerdown','keydown','focusin']){record.listeners.push([type,interrupt]);document.addEventListener(type,interrupt,true);}
  return()=>retire(record);
 }
 function pending(scope,id){
  const record=active;if(!record||record.scope!==scope||record.request.id!==id)return false;
  if(!current(record)){consumedTokens.add(record.request.token);retire(record);return false;}
  return true;
 }
 function focus(scope,id,field,heading,{ready=true}={}){
  if(!pending(scope,id)||ready!==true)return false;
  const record=active;
  const target=!field||field.disabled===true?heading:field;
  consumedTokens.add(record.request.token);
  if(!target||target.isConnected===false||typeof target.focus!=='function'){retire(record);return false;}
  // Consume before native focus: focusin can be reentrant and user callbacks
  // must not revive or redirect the same request to another task.
  retire(record);try{target.focus();return true;}catch{return false;}
 }
 function cancel(scope,token){
  const record=active;
  if(!record||record.scope!==scope||record.request.token!==token)return false;
  consumedTokens.add(record.request.token);retire(record);return true;
 }
 return {begin,focus,pending,cancel};
}
