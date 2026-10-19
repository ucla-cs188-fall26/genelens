import test from 'node:test';
import assert from 'node:assert/strict';
import {importSourcePresentation,IMPORT_DISPLAY_CHARACTERS} from '../shared/import-source-presentation.js';
test('import display is bounded independently of full original UTF-8 source',()=>{
 const text='é'.repeat(IMPORT_DISPLAY_CHARACTERS+1)+'\nFULL-SOURCE-TAIL';
 const view=importSourcePresentation(text);
 assert.equal(view.bounded,true);assert.equal(view.displayText.length,IMPORT_DISPLAY_CHARACTERS);
 assert.equal(view.characters,text.length);assert.equal(view.bytes,new TextEncoder().encode(text).length);
 assert.equal(text.endsWith('FULL-SOURCE-TAIL'),true);
});
test('small sources remain completely editable and display prefix never cuts a surrogate pair',()=>{
 const small='ACGT\n🧬';assert.deepEqual(importSourcePresentation(small),{bounded:false,displayText:small,characters:small.length,bytes:new TextEncoder().encode(small).length});
 const text='A'.repeat(IMPORT_DISPLAY_CHARACTERS-1)+'🧬tail',view=importSourcePresentation(text);
 assert.equal(view.displayText.length,IMPORT_DISPLAY_CHARACTERS-1);assert.equal(view.bounded,true);
});
