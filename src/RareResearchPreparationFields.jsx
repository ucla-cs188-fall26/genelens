import React from 'react';
import {readRareResearchPreparationFields,patchRareResearchPreparationField} from '../shared/rare-research-input-fields.js';
import {useOwnedPreparationFields} from './use-owned-preparation-fields.js';

export default function RareResearchPreparationFields(props){
 const {readOnly=false}=props;
 const fields=useOwnedPreparationFields({...props,readFields:readRareResearchPreparationFields,patchField:patchRareResearchPreparationField});
 const renderField=field=>{
  const error=fields.errorFor(field),choice=field.type==='enum'||field.type==='boolean';
  const editableField=choice?{...field,advancedOnly:false}:field;
  return <label key={field.key}>{field.label}{!choice&&` (${field.unit})`}
   {choice?<select data-rare-field={field.key} aria-label={field.label} disabled={readOnly||!fields.available}
    value={field.advancedOnly?'__advanced__':fields.valueFor(field)}
    onChange={event=>{fields.change(editableField,event.target.value);fields.commit(editableField);}}>
     <option value="" disabled={field.provided}>Omitted — producer default remains in effect</option>
     {field.advancedOnly&&<option value="__advanced__" disabled>Advanced original value retained</option>}
     {field.choices.map(value=><option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}
   </select>:<input type="text" inputMode="decimal" data-rare-field={field.key} aria-label={field.label} value={fields.valueFor(field)} readOnly={readOnly||field.advancedOnly} disabled={!fields.available}
     onChange={event=>fields.change(field,event.target.value)} onBlur={()=>fields.commit(field)} onKeyDown={event=>fields.keyDown(event,field)}
     onCompositionStart={()=>fields.compositionStart(field)} onCompositionEnd={()=>fields.compositionEnd(field)}/>}
   <small>{field.advancedOnly?'Original advanced representation retained in Advanced JSON; no conversion or default was applied.':field.hint}</small>
   {error&&<span role="alert">{error}</span>}
  </label>;
 };
 return <fieldset aria-label="Rare scenario preparation">
  <legend>Prepare simulated rare-disease scenario</legend>
  <p>Supplied simulation assumptions, not a clinical dataset or the opened DNA. Changes do not run the model. Omitted values stay omitted; Advanced JSON preserves the original configuration.</p>
  {!fields.model.ok?<p role="status">Common fields unavailable: {fields.model.error} Keep editing Advanced JSON.</p>:<>
   {renderField(fields.model.policy)}
   {fields.model.fields.filter(field=>field.common).map(renderField)}
   <details><summary>More simulation assumptions</summary>
    <p>Policy-specific values remain unchanged when switching rules. Fairness settings apply to fair MILP; robust radius applies to robust MILP. No solver runs during preparation.</p>
    {fields.model.fields.filter(field=>!field.common).map(renderField)}
   </details>
  </>}
  {fields.dirty&&<p role="status">Finish and commit each numeric draft with Enter or by leaving its field, or press Escape to revert it. Run waits for committed input.</p>}
 </fieldset>;
}
