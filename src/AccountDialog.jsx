import React from 'react';
import {LogIn} from 'lucide-react';
import Modal from './WorkspaceModal.jsx';

export default function AccountDialog({guest,userName,mode,name,email,password,pending=false,sessionUnknown=false,sessionMessage='',onRetrySession,onClose,onSignOut,onModeChange,onSubmit,onNameChange,onEmailChange,onPasswordChange}) {
  return <Modal title={guest?'Save your research':'Your account'} onClose={onClose}>
    {!guest&&<>
      <p>{pending||sessionUnknown?`Previous account: ${userName}. Browser session is being verified.`:`Signed in as ${userName}.`}</p>
      <button disabled={pending||sessionUnknown} onClick={onSignOut}>Sign out</button>
    </>}
    <div className="auth-tabs">
      <button className={mode==='register'?'active':''} onClick={()=>onModeChange('register')}>Create account</button>
      <button className={mode==='login'?'active':''} onClick={()=>onModeChange('login')}>Sign in</button>
    </div>
    {sessionMessage&&<p role="status" aria-label="Account session status">{sessionMessage}</p>}
    {sessionUnknown&&<button disabled={pending} onClick={onRetrySession}>Retry session check</button>}
    <p>{mode==='register'?'Your guest workspace, edits and history will be saved to your account.':'Open your saved sequences and version history.'}</p>
    <form onSubmit={onSubmit}>
      {mode==='register'&&<>
        <label className="field-label">Name</label>
        <input required aria-label="Your name" value={name} onChange={onNameChange}/>
      </>}
      <label className="field-label">Email</label>
      <input type="email" required aria-label="Email" value={email} onChange={onEmailChange}/>
      <label className="field-label">Password (at least 10 characters)</label>
      <input type="password" minLength={10} required aria-label="Password" value={password} onChange={onPasswordChange}/>
      <button className="primary" type="submit" disabled={pending||sessionUnknown}><LogIn size={15}/>{pending?'Verifying browser session…':mode==='register'?'Create account & save':'Sign in'}</button>
    </form>
  </Modal>;
}
