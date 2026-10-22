import React,{useState} from 'react';
import {describeEdit,editComparison} from '../shared/edit-operation-descriptor.js';

export default function EditFeedback({descriptor,onDismiss}){
 const [opened,setOpened]=useState(null);
 if(!descriptor)return null;
 const status=descriptor.persistence,labels={'local-change':'Local change',saving:'Saving','sync-paused':'Sync paused','outcome-unconfirmed':'Outcome unconfirmed',conflict:'Conflict'};
 const label=status.state==='saved'?`Saved at revision ${status.revision}`:labels[status.state]||'Status unavailable';
 const comparison=opened===descriptor.operationId?editComparison(descriptor):null;
 return React.createElement('section',{'aria-label':'Last DNA edit',className:'edit-feedback'},
  React.createElement('p',{role:'status','aria-live':'polite'},`${describeEdit(descriptor)} · ${label}`),
  status.reason?React.createElement('p',null,status.reason):null,
  React.createElement('details',{'aria-label':'Edit before and after',onToggle:event=>{if(event.target===event.currentTarget)setOpened(event.currentTarget.open?descriptor.operationId:null);}},
   React.createElement('summary',null,'Expand change'),
   comparison?React.createElement(React.Fragment,null,
    React.createElement('p',null,`Working coordinates · ${comparison.strand} display · baseline revision ${descriptor.baseline.acknowledgedRevision} · operation ${descriptor.operationId}`),
    React.createElement('pre',null,`Before [${comparison.before.workingInterval.start}, ${comparison.before.workingInterval.end})\n${comparison.before.left}[${comparison.before.changed}]${comparison.before.right}`),
    React.createElement('pre',null,`After [${comparison.after.workingInterval.start}, ${comparison.after.workingInterval.end})\n${comparison.after.left}[${comparison.after.changed}]${comparison.after.right}`)):null),
  onDismiss?React.createElement('button',{type:'button',onClick:()=>onDismiss(descriptor.operationId)},'Dismiss edit explanation'):null);
}
