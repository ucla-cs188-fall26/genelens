/** Presentation index only: aliases original arrays; never grants source authority. */
export function snapshotRecordIndex(tracks){
 let count=0;const entries=[];
 for(let trackIndex=0;trackIndex<tracks.length;trackIndex++){
  const track=tracks[trackIndex],features=track.features,start=count;count+=features.length;
  if(!Number.isSafeInteger(count))throw Error('Original result record count is unavailable.');
  entries.push({trackIndex,track,features,start,end:count});
 }
 return {tracks,entries,count};
}
/** Binary-seek the first source, then read only the requested occurrence window. */
export function snapshotRecordPage(index,page,size=100){
 const start=page*size,end=Math.min(index.count,start+size),rows=[];let low=0,high=index.entries.length;
 while(low<high){const middle=(low+high)>>>1;if(index.entries[middle].end<=start)low=middle+1;else high=middle;}
 for(let trackIndex=low;trackIndex<index.entries.length&&rows.length<size;trackIndex++){
  const entry=index.entries[trackIndex];if(entry.start>=end)break;
  for(let position=Math.max(start,entry.start);position<Math.min(end,entry.end);position++)rows.push({entry,position,offset:position-entry.start,feature:entry.features[position-entry.start]});
 }
 return rows;
}
