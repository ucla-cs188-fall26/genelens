import {chromosomeMetadataMessage} from './chromosome-metadata-message.js';

// Display state only. Opening and retrying still use the existing App guards.
export function referencePickerAvailability({assembly,catalogAssembly,sequences,status,historyIndex}){
 if(historyIndex!==null)return {disabled:true,reason:'Return to the live workspace before browsing another reference sequence.',canRetry:false};
 if(assembly==='custom')return {disabled:true,reason:'Reference sequence browsing is unavailable for custom DNA.',canRetry:false};
 if(catalogAssembly===assembly&&Array.isArray(sequences)&&sequences.length)return {disabled:false,reason:null,canRetry:false};
 const metadata=status?.assembly===assembly?status:{assembly,status:'pending',error:null};
 const empty=catalogAssembly===assembly&&Array.isArray(sequences)&&!sequences.length;
 return {disabled:true,reason:metadata.status==='ready'?(empty?'The current metadata response contains no reference sequences. Retry metadata or choose another assembly.':'The reference sequence catalog for this assembly is not available yet.'):chromosomeMetadataMessage(assembly,metadata,false),canRetry:['failed','unavailable'].includes(metadata.status)||metadata.status==='ready'&&empty};
}
