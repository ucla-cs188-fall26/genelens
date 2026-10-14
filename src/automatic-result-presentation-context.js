import React from 'react';
export const AutomaticPresentationContext=React.createContext(null);
export const useResultPresentation=()=>React.useContext(AutomaticPresentationContext);
export function useAutomaticDetail(key,initial=false){
 const presentation=useResultPresentation(),[local,setLocal]=React.useState(initial);
 return presentation?presentation.detail(key,initial):{open:local,onClick:event=>{if(event.target.closest('summary')?.parentElement!==event.currentTarget)return;event.preventDefault();setLocal(value=>!value);}};
}
export function AutomaticDetails({presentationKey,initialOpen=false,...props}){
 const detail=useAutomaticDetail(presentationKey,initialOpen);return React.createElement('details',{...props,...detail});
}
