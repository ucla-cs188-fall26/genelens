import React from 'react';
export const AutomaticPresentationContext=React.createContext(null);
export const useResultPresentation=()=>React.useContext(AutomaticPresentationContext);
export function useAutomaticDetail(key,initial=false){
 const presentation=useResultPresentation(),[local,setLocal]=React.useState(initial);
 // The private setter is callable by reveal preparation, never a DOM prop.
 return presentation?presentation.detail(key,initial):Object.defineProperty({open:local,onClick:event=>{if(event.target.closest('summary')?.parentElement!==event.currentTarget)return;event.preventDefault();setLocal(value=>!value);}},'setOpen',{value:setLocal});
}
export function AutomaticDetails({presentationKey,initialOpen=false,...props}){
 const detail=useAutomaticDetail(presentationKey,initialOpen);return React.createElement('details',{...props,...detail});
}
