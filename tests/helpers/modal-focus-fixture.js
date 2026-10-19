import {createModalFocusOwner} from '../../src/modal-focus-owner.js';
export function fixture(){
 const listeners=new Set(),tasks=[],nodes=[];
 const doc={activeElement:null,addEventListener:(type,fn)=>listeners.add(fn),removeEventListener:(type,fn)=>listeners.delete(fn),querySelectorAll:selector=>selector.includes('[role=')?nodes.filter(n=>n.modal&&n.isConnected):nodes.filter(n=>n.fallback&&n.isConnected)};
 function node(options={}){
  const n={isConnected:true,tabIndex:0,children:[],disabled:false,...options,getClientRects(){return this.isConnected&&!this.hidden?[{}]:[];},contains(target){for(let item=target;item;item=item.parent)if(item===this)return true;return false;},closest(){for(let item=this;item;item=item.parent)if(item.inert)return item;return null;},matches(){return this.disabled;},hasAttribute(name){return name==='data-workspace-modal'?!!this.managed:name==='tabindex'?!!this.explicitTabIndex:false;},querySelectorAll(){return this.children;},focus(){doc.activeElement=this;for(const fn of [...listeners])fn({target:this});}};
  nodes.push(n);return n;
 }
 doc.body=node({tabIndex:-1});doc.activeElement=doc.body;
 const opener=node(),fallback=node({fallback:true}),element=node({modal:true,managed:true,tabIndex:-1}),close=node({parent:element}),input=node({parent:element}),resize=node({parent:element});element.children=[close,input,resize];
 opener.focus();let closes=0;
 const manager=createModalFocusOwner(doc,{schedule:fn=>tasks.push(fn)}),acquire=(overrides={})=>manager.acquire({element,preferred:close,opener,onClose:()=>closes++,...overrides});
 const key=(value,extra={})=>({key:value,defaultPrevented:false,stopped:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},...extra});
 const detach=target=>{target.isConnected=false;for(const child of target.children)child.isConnected=false;doc.activeElement=doc.body;};
 const flush=()=>{while(tasks.length)tasks.shift()();};
 return {doc,node,element,close,input,resize,opener,fallback,manager,acquire,key,detach,flush,closes:()=>closes,listeners};
}
