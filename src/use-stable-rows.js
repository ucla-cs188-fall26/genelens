import {useMemo,useRef} from 'react';

// Keeps the previous array while it holds the same keys in the same order, so
// downstream preparation is not restarted by an equal list rebuilt on every pan.
export function useStableList(list,keyOf){
  const previous=useRef(null);
  return useMemo(()=>{
    const keys=list.map(keyOf),last=previous.current;
    if(last&&last.keys.length===keys.length&&last.keys.every((key,index)=>key===keys[index]))return last.list;
    previous.current={keys,list};return list;
  },[list]);
}

// Row per transcript key that survives panning: shown transcripts keep their
// row, newcomers take the lowest free row. An empty list (mid-preparation)
// keeps the last assignment so rows do not reshuffle when it repopulates.
export function useStableRows(keys){
  const previous=useRef(new Map());
  return useMemo(()=>{
    if(!keys.length)return previous.current;
    const rows=new Map(),used=new Set();
    for(const key of keys){const row=previous.current.get(key);if(row!==undefined&&!used.has(row)){rows.set(key,row);used.add(row);}}
    let free=0;
    for(const key of keys)if(!rows.has(key)){while(used.has(free))free++;rows.set(key,free);used.add(free);}
    previous.current=rows;return rows;
  },[keys.join('\u0000')]);
}
