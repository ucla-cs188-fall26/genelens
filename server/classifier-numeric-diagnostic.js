// Opt-in fixed numeric phases only. Never retain inputs, paths or model values.
const PREFIX='BIOLENS_CLASSIFIER_NUMERIC ',STAGES=['numpy-begin','numpy-end','sklearn-begin','sklearn-end','libsvm-begin','libsvm-end','artifact-begin','artifact-end','npz-begin','npz-end','validation-begin','validation-end'];
const RECORD=/^\{\s*"stage"\s*:\s*"([a-z-]+)"\s*,\s*"elapsedMs"\s*:\s*((?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)\s*\}$/;
export function createClassifierNumericCapture(){
 let line='',discard=false,finished=false,invalid=false,overflow=false;const records=[];
 function accept(){if(discard){discard=false;line='';return;}const value=line.endsWith('\r')?line.slice(0,-1):line;line='';if(!value.startsWith(PREFIX))return;const match=RECORD.exec(value.slice(PREFIX.length)),elapsed=match?Number(match[2]):NaN;if(invalid||!match||records.length>=12||match[1]!==STAGES[records.length]||!Number.isFinite(elapsed)||elapsed<0||records.length&&elapsed<records.at(-1).elapsedMs){invalid=true;return;}records.push({stage:match[1],elapsedMs:elapsed});}
 function feed(chunk){if(finished)return;for(let offset=0;offset<chunk.length;offset+=8192){const text=typeof chunk==='string'?chunk.slice(offset,offset+8192):chunk.subarray(offset,offset+8192).toString('utf8');for(const char of text){if(char==='\n'){accept();continue;}if(discard)continue;if(line.length>=256){if(line.startsWith(PREFIX)){invalid=true;overflow=true;}line='';discard=true;}else line+=char;}}}
 function finish(){if(finished)return;finished=true;if(line.startsWith(PREFIX))invalid=true;line='';}
 return Object.freeze({feed,finish,status:()=>({records:records.map(value=>({...value})),last:!invalid&&records.length?{...records.at(-1)}:null,invalid,overflow,complete:!invalid&&records.length===12})});
}
