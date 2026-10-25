import React,{useInsertionEffect,useRef,useState} from 'react';
import {LogIn} from 'lucide-react';
import Modal from './WorkspaceModal.jsx';
const ownData=(object,key)=>object&&typeof object==='object'?Object.getOwnPropertyDescriptor(object,key)?.value:undefined;

export default function AccountDialog({guest,userName,mode,name,email,password,pending=false,sessionUnknown=false,sessionMessage='',onRetrySession,onClose,onSignOut,onModeChange,onSubmit,onNameChange,onEmailChange,onPasswordChange,accountOwner,isCurrentAccountOwner,captureModalSession,isCurrentModalSession}) {
  const committed=useRef(null),opening=useRef(null),admitting=useRef(null),[intent,setIntent]=useState(()=>({owner:accountOwner,switching:false})),currentIntent=useRef(intent),[handoffError,setHandoffError]=useState(null);
  const scoped=accountOwner!==undefined||isCurrentAccountOwner!==undefined||captureModalSession!==undefined||isCurrentModalSession!==undefined;
  useInsertionEffect(()=>{if(!opening.current||opening.current.owner!==accountOwner){let session=null;try{if(scoped&&typeof captureModalSession==='function')session=captureModalSession();}catch{}opening.current={owner:accountOwner,session};}const entry={owner:accountOwner,pending,sessionUnknown,scoped,isCurrentAccountOwner,isCurrentModalSession,session:opening.current.session};committed.current=entry;return()=>{if(committed.current===entry)committed.current=null;};});
  useInsertionEffect(()=>()=>{committed.current=null;opening.current=null;},[]);
  const current=()=>{try{const entry=committed.current;if(!entry||entry.owner!==accountOwner||entry.pending||entry.sessionUnknown||currentIntent.current!==intent)return false;return !entry.scoped||(!!entry.owner&&entry.session!==null&&typeof entry.isCurrentAccountOwner==='function'&&typeof entry.isCurrentModalSession==='function'&&entry.isCurrentAccountOwner(entry.owner)===true&&entry.isCurrentModalSession(entry.session)===true&&entry.isCurrentAccountOwner(entry.owner)===true&&committed.current===entry&&currentIntent.current===intent);}catch{return false;}};
  const choose=switching=>{
    if(admitting.current)return false;const invocation={};admitting.current=invocation;
    try{if(!current())return false;const next={owner:accountOwner,switching};currentIntent.current=next;setIntent(next);setHandoffError(null);return true;}
    finally{if(admitting.current===invocation)admitting.current=null;}
  };
  const prepare=(callback,value)=>{
    if(admitting.current)return false;const invocation={};admitting.current=invocation;
    const entry=committed.current,same=()=>committed.current===entry&&currentIntent.current===intent&&admitting.current===invocation;
    const ownerReady=()=>{try{return same()&&entry.isCurrentAccountOwner(entry.owner)===true&&same();}catch{return false;}};
    const unavailable=()=>{if(same()&&(!entry.scoped||ownerReady()))setHandoffError({owner:accountOwner,intent,message:'Account preparation could not continue. Close and reopen Account.'});};
    try{
      if(!entry||typeof callback!=='function'||!current()||!same())return false;
      const receipt=entry.scoped?callback(value,{owner:entry.owner,session:entry.session}):callback(value);
      if(!same())return false;
      if(!entry.scoped)return true;
      if(entry.scoped){
        const nextOwner=ownData(receipt,'owner'),previousSession=ownData(receipt,'previousSession'),session=ownData(receipt,'session');
        if(nextOwner!==entry.owner||previousSession!==entry.session||session==null||session===entry.session||!same()||!ownerReady()||entry.isCurrentModalSession(session)!==true||!ownerReady()||entry.isCurrentModalSession(session)!==true||!same()){unavailable();return false;}
        opening.current={owner:entry.owner,session};committed.current={...entry,session};
      }
      const next={owner:accountOwner,switching:intent.switching};currentIntent.current=next;setIntent(next);setHandoffError(null);return true;
    }catch(error){unavailable();throw error;}
    finally{if(admitting.current===invocation)admitting.current=null;}
  };
  const switching=!guest&&intent.owner===accountOwner&&intent.switching,showCredentials=guest||switching;
  const fieldReadOnly=scoped&&(pending||sessionUnknown);
  const unavailableScope=scoped&&(!accountOwner||typeof isCurrentAccountOwner!=='function'||typeof captureModalSession!=='function'||typeof isCurrentModalSession!=='function');
  return <Modal title={guest?'Save your research':'Your account'} onClose={onClose}>
    {!guest&&<>
      <p>{pending||sessionUnknown?`Previous account: ${userName}. Browser session is being verified.`:`Signed in as ${userName}.`}</p>
      <p>Switch account to sign in with different credentials.</p>
      <button disabled={pending||sessionUnknown||unavailableScope} onClick={()=>choose(!switching)}>{switching?'Cancel switching':'Switch account'}</button>
      {unavailableScope&&<p role="status">Account switching is not ready for this session. Close and reopen Account.</p>}
      <button disabled={pending||sessionUnknown} onClick={onSignOut}>Sign out</button>
    </>}
    {showCredentials&&<div className="auth-tabs">
      <button disabled={fieldReadOnly||unavailableScope} className={mode==='register'?'active':''} onClick={()=>scoped?prepare(onModeChange,'register'):onModeChange('register')}>Create account</button>
      <button disabled={fieldReadOnly||unavailableScope} className={mode==='login'?'active':''} onClick={()=>scoped?prepare(onModeChange,'login'):onModeChange('login')}>Sign in</button>
    </div>}
    {sessionMessage&&<p role="status" aria-label="Account session status">{sessionMessage}</p>}
    {!sessionMessage&&fieldReadOnly&&<p role="status" aria-label="Account preparation status">{pending?'Wait for browser-session verification before editing account details.':'Verify the browser session before editing account details. Use Retry session check.'}</p>}
    {handoffError&&handoffError.owner===accountOwner&&handoffError.intent===intent&&<p role="status" aria-label="Account preparation status">{handoffError.message}</p>}
    {sessionUnknown&&<button disabled={pending} onClick={onRetrySession}>Retry session check</button>}
    {showCredentials&&<p>{guest&&mode==='register'?'Your browser guest workspace, edits and history can be saved to a durable account.':mode==='register'?'Create a different account.':'Open your saved sequences and version history.'}</p>}
    <form hidden={!showCredentials} onSubmit={onSubmit}>
      {mode==='register'&&<>
        <label className="field-label">Name</label>
        <input required readOnly={fieldReadOnly} aria-label="Your name" value={name} onChange={scoped?event=>prepare(onNameChange,event):onNameChange}/>
      </>}
      <label className="field-label">Email</label>
      <input type="email" required readOnly={fieldReadOnly} aria-label="Email" value={email} onChange={scoped?event=>prepare(onEmailChange,event):onEmailChange}/>
      <label className="field-label">Password (at least 10 characters)</label>
      <input type="password" minLength={10} required readOnly={fieldReadOnly} aria-label="Password" value={password} onChange={scoped?event=>prepare(onPasswordChange,event):onPasswordChange}/>
      <button className="primary" type="submit" disabled={pending||sessionUnknown}><LogIn size={15}/>{pending?'Verifying browser session…':mode==='register'?'Create account & save':'Sign in'}</button>
    </form>
  </Modal>;
}
