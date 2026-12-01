import React,{useState} from 'react';
import {Send,CornerDownLeft,HelpCircle,Check} from 'lucide-react';
import {interpretFunctionRequest,describeInterpretation} from '../shared/function-request-language.js';

// Prototype B: say it in plain English, see exactly what will be submitted.
// Nothing is sent from here. "Use this request" only fills the existing
// Desired function field, which stays editable below.
export default function FunctionRequestChat({turns=[],onTurns,onUse,disabled=false,disabledReason=''}){
  const [draft,setDraft]=useState('');
  const latest=turns.at(-1)||null;

  function submit(event){
    event.preventDefault();
    const said=draft.trim();
    if(!said||disabled)return;
    const interpretation=interpretFunctionRequest(said);
    onTurns([...turns,{said,interpretation}].slice(-12));
    setDraft('');
  }

  return <section className="request-chat" aria-label="Describe the DNA you want">
    <p className="request-chat-intro">Write what the DNA should do in your own words. I will show you the request it becomes before anything runs.</p>
    <ol className="request-chat-transcript" aria-label="Request conversation">
      {turns.map((turn,index)=><li key={index}>
        <p className="request-chat-said"><span className="request-chat-who">You</span>{turn.said}</p>
        <div className="request-chat-read">
          <p>{describeInterpretation(turn.interpretation)}</p>
          {turn.interpretation.constraints.length>0&&<ul className="request-chat-chips">
            {turn.interpretation.constraints.map(constraint=><li key={constraint.label} title={constraint.detail}>
              <Check size={12} aria-hidden="true"/>{constraint.label}
            </li>)}
          </ul>}
          {turn.interpretation.questions.map(question=><p key={question} className="request-chat-question">
            <HelpCircle size={13} aria-hidden="true"/>{question}
          </p>)}
        </div>
      </li>)}
    </ol>
    {latest&&<div className="request-chat-outcome">
      <p className="field-label">The request this becomes</p>
      <pre className="request-chat-canonical">{latest.interpretation.canonicalFunction}</pre>
      <p className="request-chat-note">{latest.interpretation.ready
        ?'Written the way the training examples were written, so the model reads it the same way.'
        :'Passed on exactly as you wrote it, because no requirement I recognise was found.'}</p>
      <button type="button" disabled={disabled||!latest.interpretation.canonicalFunction} onClick={()=>onUse(latest.interpretation.canonicalFunction)}>
        <CornerDownLeft size={13} aria-hidden="true"/>
        Use this request
      </button>
      {disabled&&disabledReason&&<small role="status">{disabledReason}</small>}
    </div>}
    <form className="request-chat-entry" onSubmit={submit}>
      <label className="field-label" htmlFor="request-chat-draft">In your own words</label>
      <textarea id="request-chat-draft" rows={2} maxLength={2000} value={draft} disabled={disabled}
        placeholder="e.g. a short piece of DNA with an EcoRI site that encodes the peptide MALA"
        onChange={event=>setDraft(event.target.value)}/>
      <button type="submit" disabled={disabled||!draft.trim()}>
        <Send size={13} aria-hidden="true"/>
        Read my request
      </button>
      {turns.length>0&&<button type="button" disabled={disabled} onClick={()=>onTurns([])}>Start over</button>}
    </form>
  </section>;
}
