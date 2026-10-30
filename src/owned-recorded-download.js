import {prepareOwnedRecordedRunExport} from './owned-recorded-run-derivatives.js';
import {createDownloadLinkConsumer} from './download-link-consumer.js';

/** One original recorded export and its actual link consumer. The caller must
 * release this owner when that consumer is removed. Requesting a browser
 * download is an indivisible platform handoff, not proof of native completion.
 * No elapsed-time callback refunds the source, Blob or URL backing. */
export async function prepareOwnedRecordedDownload(value,options={}){
 let name=options.name;
 if(typeof name!=='string'||!name)throw TypeError('Original download filename required.');
 const preparing=prepareOwnedRecordedRunExport(value,{scope:options.scope,artifact:options.artifact,isCurrent:options.isCurrent,signal:options.signal,downloadName:name});value=null;options=null;
 return createDownloadLinkConsumer(await preparing,name);
}
