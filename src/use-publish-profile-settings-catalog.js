import {useContext,useEffect} from 'react';
import {ProfileSettingsCatalogContext} from './profile-settings-catalog-context.js';
import {verifiedJasparCatalog} from '../shared/jaspar-library.js';

/** Published metadata belongs to the mounted scientific controller, not to
 * whether its ordinary settings rows are currently drawn. No load or retry. */
export function usePublishProfileSettingsCatalog(controller,enabled=true){
 const channel=useContext(ProfileSettingsCatalogContext);
 useEffect(()=>{const current=!controller.ownedCatalogConsumer||controller.ownedCatalogConsumer.isCurrent(),library=current?controller.library:null;return enabled?channel?.claim({status:current?controller.status:'pending',library,rowTargetsReady:current&&controller.status==='ready'&&!!verifiedJasparCatalog(library)}):undefined;},[channel,enabled,controller.status,controller.library,controller.ownedCatalogConsumer]);
 // Declared after the actual channel effect: context aliases clear first.
 useEffect(()=>{if(!enabled)return;const held=controller.ownedCatalogConsumer?.claim('profile');return()=>held?.release();},[enabled,controller.ownedCatalogConsumer]);
}
