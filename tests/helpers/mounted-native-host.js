import React,{useLayoutEffect,useRef} from 'react';

/** Execute every real React child/hook, replacing only native DOM output. */
export function createMountedNativeHost(){
 const hosts=new Set();
 const content=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(content).join(''):React.isValidElement(value)?content(value.props.children):'';
 function Host({tag,...props}){
  const ref=useRef(null);if(!ref.current)ref.current={tag,open:!!props.open};
  const node=ref.current;node.props=props;if(props.open!==undefined)node.open=!!props.open;
  useLayoutEffect(()=>{hosts.add(node);return()=>hosts.delete(node);},[]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 const create=(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children);
 // Flat native inventory is intentional: no function child is manually called
 // or silently omitted. Each native node exposes its rendered textual content.
 return {create,snapshot:()=>({children:[...hosts].map(node=>({type:node.tag,props:node.props,children:[content(node.props.children)]}))}),get nodes(){return [...hosts];},get size(){return hosts.size;}};
}
