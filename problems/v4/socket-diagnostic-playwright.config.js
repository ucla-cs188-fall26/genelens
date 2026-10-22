// Separate diagnostic ownership only: original cases/use/timeouts unchanged.
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const file=process.env.BIOLENS_SOCKET_BASE_CONFIG;
if(!file||!path.isAbsolute(file)||path.basename(file)!=='playwright.config.js')throw Error('Exact snapshot base config required');
const {default:original}=await import(pathToFileURL(file).href);
export default {...original,testDir:path.resolve(path.dirname(file),original.testDir||'e2e'),webServer:undefined};
