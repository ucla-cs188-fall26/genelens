import {assertArchiveBounds} from './archive-format.js';

/** Physical download bytes obey the same UTF8 budget as project import. */
export function serializeProjectArchive(bundle){
 assertArchiveBounds(bundle);
 return JSON.stringify(bundle);
}
