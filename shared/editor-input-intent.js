/** Resolve the user's display-oriented splice without losing invalid raw text.
 * Validate before uppercasing: Unicode case expansion is not DNA conversion. */
export function nativeEditorIntent(visible,raw,captured){
 let start=0,end=visible.length,inserted;
 if(captured&&captured.value===visible){
  start=captured.start;end=captured.end;
  if(captured.type==='deleteContentBackward'&&start===end)start=Math.max(0,start-1);
  if(captured.type==='deleteContentForward'&&start===end)end=Math.min(visible.length,end+1);
  const count=raw.length-(visible.length-(end-start));
  if(count>=0&&raw.slice(0,start).toUpperCase()===visible.slice(0,start)&&raw.slice(start+count).toUpperCase()===visible.slice(end))inserted=raw.slice(start,start+count);
 }
 if(inserted===undefined){
  start=0;while(start<visible.length&&start<raw.length&&visible[start]===raw[start].toUpperCase())start++;
  let suffix=0;while(suffix<visible.length-start&&suffix<raw.length-start&&visible.at(-1-suffix)===raw.at(-1-suffix).toUpperCase())suffix++;
  end=visible.length-suffix;inserted=raw.slice(start,raw.length-suffix);
 }
 return {start,end,raw:inserted,valid:! /[^ACGTRYSWKMBDHVN]/i.test(inserted),sequence:inserted.toUpperCase()};
}
export function correctionEditorPreview({context,start,end,raw,strand,caret={start:raw.length,end:raw.length},reason='Invalid DNA input retained for correction.'}){
 return {schema:'biolens-native-edit-preview/1',payload:{start,end,sequence:''},position:start,context:{...context},canonicalRange:strand==='-'?{start:context.sequence.length-end,end:context.sequence.length-start}:{start,end},strand,replacementDraft:raw,reviewCaret:{start:Math.max(0,Math.min(raw.length,caret.start)),end:Math.max(0,Math.min(raw.length,caret.end))},correctionReason:reason};
}
