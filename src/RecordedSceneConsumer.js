import {useRecordedDisplayConsumer,useRecordedResumeConsumer} from './use-recorded-app-display-receiver.js';
import {useOwnedRecordedAppSelection} from './use-owned-recorded-app-renderer.js';

// This component lives in the actual Canvas root. Its cleanup acknowledges
// only the original React scene alias, never downstream GPU disposal.
export default function RecordedSceneConsumer({publishers,receiver,displayReceipt,resumeReceipt}){
 useOwnedRecordedAppSelection(publishers,'scene');
 useRecordedDisplayConsumer(receiver,displayReceipt,'scene');
 useRecordedResumeConsumer(receiver,resumeReceipt,'scene');
 return null;
}
