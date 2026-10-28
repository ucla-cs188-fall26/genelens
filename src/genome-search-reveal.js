// Scroll only the owned suggestion list. scrollIntoView may move the document
// or enclosing workspace, so it is deliberately not used for keyboard reveal.
export function revealGenomeSearchOption(list,option){
 if(!list||!option||list.isConnected===false||option.isConnected===false||!list.contains?.(option)||!list.getBoundingClientRect||!option.getBoundingClientRect||!(list.clientHeight>0))return false;
 const bounds=list.getBoundingClientRect(),row=option.getBoundingClientRect(),top=bounds.top+(list.clientTop||0),bottom=top+list.clientHeight;
 if(![top,bottom,row.top,row.bottom,list.scrollTop].every(Number.isFinite))return false;
 const delta=row.top<top||row.bottom-row.top>list.clientHeight?row.top-top:row.bottom>bottom?row.bottom-bottom:0;
 if(!delta)return false;
 list.scrollTop+=delta;return true;
}
