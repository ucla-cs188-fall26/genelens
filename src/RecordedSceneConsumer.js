import {useOwnedRecordedAppSelection} from './use-owned-recorded-app-renderer.js';

// This component lives in the actual Canvas root. Its cleanup acknowledges
// only the original React scene alias, never downstream GPU disposal.
export default function RecordedSceneConsumer({publishers}){
 useOwnedRecordedAppSelection(publishers,'scene');
 return null;
}
