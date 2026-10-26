import React from 'react';import {ancestryInputPresentation} from '../shared/ancestry-input-presentation.js';
export default function AncestryInputReview({kind,input}){
 const review=ancestryInputPresentation(kind,input);
 return <details className="ancestry-input-review" aria-label="Current ancestry input provenance"><summary>Review current ancestry input</summary>
  <p>{review.reason}</p><p>This review describes the input model currently used by Run. Recognized imported data enters it only after the separate explicit preparation action. No genotypes, frequencies or model identities can be edited here.</p>
  <dl>{review.rows.map(row=><div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
 </details>;
}
