import {useContext,useEffect} from 'react';
import {ProfileSettingsCatalogContext} from './profile-settings-catalog-context.js';
import {verifiedJasparCatalog} from '../shared/jaspar-library.js';

/** Published metadata belongs to the mounted scientific controller, not to
 * whether its ordinary settings rows are currently drawn. No load or retry. */
export function usePublishProfileSettingsCatalog(controller,enabled=true){
 const channel=useContext(ProfileSettingsCatalogContext);
 useEffect(()=>enabled?channel?.claim({status:controller.status,library:controller.library,rowTargetsReady:controller.status==='ready'&&!!verifiedJasparCatalog(controller.library)}):undefined,[channel,enabled,controller.status,controller.library]);
}
