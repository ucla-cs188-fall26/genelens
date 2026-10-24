import React from 'react';
import {readRareResearchInputFields,patchRareResearchConfigField} from '../shared/rare-research-input-fields.js';
import {useOwnedPreparationFields} from './use-owned-preparation-fields.js';

export default function RareResearchPreparationFields(props){
 const {readOnly=false}=props;
 const fields=useOwnedPreparationFields({...props,readFields:readRareResearchInputFields,patchField:patchRareResearchConfigField});
 return <fieldset aria-label="Rare scenario preparation">
  <legend>Prepare simulated rare-disease scenario</legend>
  <p>Supplied simulation assumptions, not a clinical dataset or the opened DNA. Changes do not run the model. Omitted values stay omitted; Advanced JSON retains all other assumptions.</p>
  {!fields.model.ok?<p role="status">Common fields unavailable: {fields.model.error} Keep editing Advanced JSON.</p>:fields.model.fields.map(field=>{
   const error=fields.errorFor(field);
   return <label key={field.key}>{field.label} ({field.unit})
    <input type="text" inputMode="decimal" data-rare-field={field.key} aria-label={field.label} value={fields.valueFor(field)} readOnly={readOnly||field.advancedOnly} disabled={!fields.available}
     onChange={event=>fields.change(field,event.target.value)} onBlur={()=>fields.commit(field)} onKeyDown={event=>fields.keyDown(event,field)}
     onCompositionStart={()=>fields.compositionStart(field)} onCompositionEnd={()=>fields.compositionEnd(field)}/>
    <small>{field.advancedOnly?'Advanced seed representation retained unchanged; edit it in Advanced JSON.':field.hint}</small>
    {error&&<span role="alert">{error}</span>}
   </label>;
  })}
  {fields.dirty&&<p role="status">Finish and commit each numeric draft with Enter or by leaving its field, or press Escape to revert it. Run waits for committed input.</p>}
 </fieldset>;
}
