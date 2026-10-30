import {useLayoutEffect,useRef} from 'react';
import {useThree} from '@react-three/fiber';
import {canonicalSpanRecords,acknowledgeCanonicalSpanCommit,acknowledgeCanonicalSpanRelease,acknowledgeCanonicalSpanUnmount} from './owned-canonical-transcript-presentation.js';

/** Actual Canvas commit/cleanup for source-span aliases. Receipts contain only
 * opaque constructor tokens; permission loss alone never acknowledges cleanup. */
export function useCanonicalTranscriptSpanScene(preparation){
 const root=useThree(state=>state.get),token=preparation?.spanCleanup??preparation?.spanCapsule,presenter=preparation?.spanPresenter,committedPresenter=useRef(null);
 const spans=preparation?.spanCapsule?canonicalSpanRecords(preparation.spanCapsule,root):undefined;
 useLayoutEffect(()=>{committedPresenter.current=presenter;acknowledgeCanonicalSpanCommit(token,root,spans===null||spans===undefined);return()=>acknowledgeCanonicalSpanRelease(token,root);},[token,root,presenter,spans!==null&&spans!==undefined]);
 useLayoutEffect(()=>()=>acknowledgeCanonicalSpanUnmount(committedPresenter.current,root),[root]);
 return spans;
}
