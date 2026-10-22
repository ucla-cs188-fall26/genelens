// Only disposable reads are aborted. A dispatched document event is untouched.
export function retireDocumentOpenRead(ref){const read=ref?.current;if(!read)return;if(ref.current===read)ref.current=null;read.controller.abort();}
