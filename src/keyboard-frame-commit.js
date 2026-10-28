import {flushSync as flushDOM} from 'react-dom';
/** Called only after the owned keyboard controller has coalesced its RAF.
 * A current Canvas supplies its own synchronous committer; keeping that import
 * in ViewerProjection preserves the lazy scene boundary. Never retries update. */
export function commitKeyboardFrame(update,commitScene){
 if(typeof update!=='function')throw TypeError('One keyboard view update is required.');
 const commit=()=>flushDOM(update);
 return typeof commitScene==='function'?commitScene(commit):commit();
}
