import React,{useState} from 'react';
export default function LegacyLayoutReview({migration,onCopy,onKeep}){
 const [error,setError]=useState(null);if(migration?.copied)return <p>Explicitly copied from an older actor-only arrangement. Its earlier workspace is unrecorded; the original data remains retained.</p>;if(!migration?.available)return null;
 const run=callback=>{try{if(callback?.()!==true)setError({owner:migration,text:'This arrangement review is no longer current. Reopen layout settings.'});}catch(value){setError({owner:migration,text:value.message});}};
 return <section aria-label="Previous arrangement review"><p>Your older arrangement is retained without a recorded workspace. It has not been applied here. Copy it into this workspace, or keep this workspace's current arrangement.</p><button type="button" disabled={migration.blocked} onClick={()=>run(onCopy)}>Copy previous arrangement into this workspace</button><button type="button" disabled={migration.blocked} onClick={()=>run(onKeep)}>Keep this workspace's arrangement</button>{error?.owner===migration&&<p role="status">{error.text}</p>}</section>;
}
