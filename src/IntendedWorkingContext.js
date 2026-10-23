import React from 'react';

/** Passive HTML inset only: no picking, focus, mutation or camera ownership. */
export function IntendedWorkingContext({context}){
 if(!context)return null;
 const row=(name,value)=>React.createElement('div',{key:name},
  name+' ',React.createElement('code',null,value.left,
   React.createElement('mark',{style:{background:name==='Before'?'#61384c':'#604c28',color:'inherit'}},value.changed.text||'∅'),value.right),
  value.changed.omitted?React.createElement('small',{style:{fontSize:12}},` (${value.changed.omitted} changed bases omitted)`):null);
 return React.createElement('section',{'aria-label':'Intended working-context preview',style:{pointerEvents:'none',fontSize:12,overflowWrap:'anywhere',maxWidth:340}},
  React.createElement('strong',null,'Intended working context'),
  React.createElement('div',null,`${context.strand} strand · ${context.persistence} · ${context.counts.removed} removed / ${context.counts.inserted} inserted`),
  React.createElement('div',null,`Working [${context.before.interval.start}, ${context.before.interval.end}) → [${context.after.interval.start}, ${context.after.interval.end})`),
  React.createElement('small',{style:{fontSize:12}},'Preview only; not positioned on acknowledged DNA. Expand the retained edit explanation for full changed bases.'),
  row('Before',context.before),row('After',context.after));
}
