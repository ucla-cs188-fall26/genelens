// Opt-in observation only. No paths, values, Python process or model authority.
const PREFIX='import time:',MAX_LINE=256,MAX_RECORDS=8192,MAX_MODULES=16;
const MODULE=/^(?:numpy|scipy|sklearn|pandas|pyarrow|joblib|threadpoolctl)(?:\.[A-Za-z_][A-Za-z0-9_]*){0,15}$/;
export function createClassifierImportCapture(){
 let line='',discard=false,finished=false,overflow=false,invalid=0,observed=0;
 const slowest=[];
 const accept=()=>{
  if(discard){discard=false;line='';return;}
  const value=line.endsWith('\r')?line.slice(0,-1):line;line='';
  if(!value.startsWith(PREFIX))return;
  if(value==='import time: self [us] | cumulative | imported package')return;
  if(observed>=MAX_RECORDS){overflow=true;return;}
  observed++;
  const match=/^import time:\s+(\d+)\s+\|\s+(\d+)\s+\|\s+([A-Za-z_][A-Za-z0-9_.]*)$/.exec(value);
  if(!match){invalid++;return;}
  const selfUs=Number(match[1]),cumulativeUs=Number(match[2]),module=match[3];
  if(!Number.isSafeInteger(selfUs)||!Number.isSafeInteger(cumulativeUs)||selfUs<0||cumulativeUs<selfUs||cumulativeUs>1e12||module.length>128){invalid++;return;}
  if(!MODULE.test(module))return;
  slowest.push({module,selfUs,cumulativeUs});
  slowest.sort((a,b)=>b.selfUs-a.selfUs||b.cumulativeUs-a.cumulativeUs||a.module.localeCompare(b.module));
  slowest.length=Math.min(slowest.length,MAX_MODULES);
 };
 const feed=chunk=>{
  if(finished)return;
  for(let offset=0;offset<chunk.length;offset+=8192){
   const text=typeof chunk==='string'?chunk.slice(offset,offset+8192):chunk.subarray(offset,offset+8192).toString('utf8');
   for(const char of text){if(char==='\n'){accept();continue;}if(discard)continue;if(line.length>=MAX_LINE){if(line.startsWith(PREFIX))overflow=true;line='';discard=true;}else line+=char;}
  }
 };
 const finish=()=>{if(finished)return;finished=true;if(line||discard)accept();};
 const status=()=>({observed,invalid,overflow,slowest:slowest.map(row=>({...row}))});
 const summary=()=>{const value=status();return ` Diagnostic import timings (observational; may perturb timing): ${value.slowest.map(row=>`${row.module} self=${row.selfUs}us cumulative=${row.cumulativeUs}us`).join('; ')||'no verified package records'}; records=${value.observed}, invalid=${value.invalid}, overflow=${value.overflow}.`;};
 return Object.freeze({feed,finish,status,summary});
}
