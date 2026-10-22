import {useInsertionEffect} from 'react';
import {retireDocumentOpenRead} from './document-open-read.js';
export function useDocumentOpenReadLifetime(ref){
 useInsertionEffect(()=>{if(ref.current&&!ref.current.isCurrent())retireDocumentOpenRead(ref);});
 useInsertionEffect(()=>()=>retireDocumentOpenRead(ref),[ref]);
}
